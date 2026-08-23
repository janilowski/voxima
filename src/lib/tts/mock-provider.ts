import type { TtsProvider, TtsRequest, TtsResult } from './provider';

const SAMPLE_RATE = 8_000;
const HEADER_SIZE = 44;

function writeAscii(view: DataView, offset: number, value: string): void {
	for (let index = 0; index < value.length; index += 1) {
		view.setUint8(offset + index, value.charCodeAt(index));
	}
}

function requestSeed(request: TtsRequest): number {
	const settings = Object.entries(request.settings ?? {}).sort(([left], [right]) =>
		left < right ? -1 : left > right ? 1 : 0
	);
	const input = JSON.stringify({
		text: request.text.normalize('NFC'),
		language: request.language,
		modelId: request.modelId,
		voiceId: request.voiceId,
		outputFormat: request.outputFormat,
		settings
	});
	let hash = 0x811c9dc5;

	for (let index = 0; index < input.length; index += 1) {
		hash ^= input.charCodeAt(index);
		hash = Math.imul(hash, 0x01000193);
	}

	return hash >>> 0;
}

function createMockWave(request: TtsRequest): TtsResult {
	const normalizedText = request.text.trim().normalize('NFC');
	const durationSeconds = Math.max(0.6, Math.min(3, normalizedText.length / 160));
	const sampleCount = Math.round(SAMPLE_RATE * durationSeconds);
	const bytes = new Uint8Array(HEADER_SIZE + sampleCount * 2);
	const view = new DataView(bytes.buffer);
	const dataSize = sampleCount * 2;

	writeAscii(view, 0, 'RIFF');
	view.setUint32(4, bytes.length - 8, true);
	writeAscii(view, 8, 'WAVE');
	writeAscii(view, 12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, SAMPLE_RATE, true);
	view.setUint32(28, SAMPLE_RATE * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	writeAscii(view, 36, 'data');
	view.setUint32(40, dataSize, true);

	const frequency = 220 + (requestSeed(request) % 180);
	const fadeSamples = Math.min(Math.round(SAMPLE_RATE * 0.04), Math.floor(sampleCount / 2));

	for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex += 1) {
		const fadeIn = fadeSamples === 0 ? 1 : Math.min(sampleIndex / fadeSamples, 1);
		const fadeOut =
			fadeSamples === 0 ? 1 : Math.min((sampleCount - sampleIndex - 1) / fadeSamples, 1);
		const envelope = Math.max(0, Math.min(fadeIn, fadeOut));
		const sample = Math.round(
			Math.sin((2 * Math.PI * frequency * sampleIndex) / SAMPLE_RATE) * 1_200 * envelope
		);
		view.setInt16(HEADER_SIZE + sampleIndex * 2, sample, true);
	}

	return { bytes, mediaType: 'audio/wav', durationSeconds: sampleCount / SAMPLE_RATE };
}

export class MockTtsProvider implements TtsProvider {
	readonly id = 'mock';
	readonly name = 'Mock audio';

	async synthesize(request: TtsRequest, signal?: AbortSignal): Promise<TtsResult> {
		if (!request.text.trim()) throw new Error('Cannot synthesize empty text.');
		if (signal?.aborted) throw new DOMException('Synthesis was aborted.', 'AbortError');

		await Promise.resolve();
		if (signal?.aborted) throw new DOMException('Synthesis was aborted.', 'AbortError');

		return createMockWave(request);
	}
}
