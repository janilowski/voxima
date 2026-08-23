import { describe, expect, it } from 'vitest';
import { MockTtsProvider } from './mock-provider';
import type { TtsRequest } from './provider';

const request: TtsRequest = {
	text: 'A deterministic mock sentence.',
	language: 'en-US',
	modelId: 'mock-v1',
	voiceId: 'mock-voice',
	outputFormat: 'wav'
};

describe('MockTtsProvider', () => {
	it('returns a valid deterministic PCM WAV', async () => {
		const provider = new MockTtsProvider();
		const first = await provider.synthesize(request);
		const second = await provider.synthesize(request);
		const view = new DataView(first.bytes.buffer, first.bytes.byteOffset, first.bytes.byteLength);
		const ascii = (start: number, end: number) =>
			String.fromCharCode(...first.bytes.slice(start, end));

		expect(first.mediaType).toBe('audio/wav');
		expect(ascii(0, 4)).toBe('RIFF');
		expect(ascii(8, 12)).toBe('WAVE');
		expect(ascii(36, 40)).toBe('data');
		expect(view.getUint32(4, true)).toBe(first.bytes.length - 8);
		expect(view.getUint32(40, true)).toBe(first.bytes.length - 44);
		expect(first.bytes).toEqual(second.bytes);
	});

	it('produces the same audio for canonically equivalent text', async () => {
		const provider = new MockTtsProvider();
		const decomposed = await provider.synthesize({ ...request, text: 'Cafe\u0301' });
		const composed = await provider.synthesize({ ...request, text: 'Café' });

		expect(decomposed.bytes).toEqual(composed.bytes);
	});

	it('supports aborting synthesis before the mock result is created', async () => {
		const provider = new MockTtsProvider();
		const controller = new AbortController();
		const result = provider.synthesize(request, controller.signal);
		controller.abort();

		await expect(result).rejects.toMatchObject({ name: 'AbortError' });
	});

	it('rejects empty requests', async () => {
		const provider = new MockTtsProvider();

		await expect(provider.synthesize({ ...request, text: '  ' })).rejects.toThrow(
			'Cannot synthesize empty text.'
		);
	});
});
