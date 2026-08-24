import { invoke, isTauri } from '@tauri-apps/api/core';
import type { TtsProvider, TtsRequest, TtsResult } from './provider';

export type KokoroModelPhase = 'missing' | 'downloading' | 'verifying' | 'ready' | 'error';

export type KokoroModelStatus = {
	phase: KokoroModelPhase;
	downloadedBytes: number;
	totalBytes: number;
	currentFile?: string;
	error?: string;
	availableBytes: number;
	revision: string;
};

export type KokoroSynthesisMetrics = {
	phonemizeMs: number;
	predictorMs: number;
	prosodyMs: number;
	sourceMs: number;
	vocoderMs: number;
	inverseStftMs: number;
	totalMs: number;
	phonemeCount: number;
	frameCount: number;
};

export type KokoroSynthesisReport = KokoroSynthesisMetrics & { durationSeconds: number };

type NativeSynthesisResult = {
	audioBase64: string;
	mediaType: string;
	durationSeconds: number;
	metrics: KokoroSynthesisMetrics;
};

const COMMAND = 'plugin:kokoro|';

export const isKokoroNativeAvailable = isTauri;

export function getKokoroModelStatus(): Promise<KokoroModelStatus> {
	return invoke(`${COMMAND}model_status`);
}

export function startKokoroModelDownload(): Promise<KokoroModelStatus> {
	return invoke(`${COMMAND}start_download`);
}

export function cancelKokoroModelDownload(): Promise<KokoroModelStatus> {
	return invoke(`${COMMAND}cancel_download`);
}

export function deleteKokoroModel(): Promise<KokoroModelStatus> {
	return invoke(`${COMMAND}delete_model`);
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
	const binary = atob(value);
	const bytes = new Uint8Array(new ArrayBuffer(binary.length));
	for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
	return bytes;
}

export class KokoroLiteRtProvider implements TtsProvider {
	readonly id = 'kokoro-litert';
	readonly name = 'Kokoro on device';
	readonly chunkOptions = { targetCharacters: 140, maxCharacters: 220 } as const;

	constructor(private readonly onmetrics?: (report: KokoroSynthesisReport) => void) {}

	async synthesize(request: TtsRequest, signal?: AbortSignal): Promise<TtsResult> {
		if (!request.text.trim()) throw new Error('Cannot synthesize empty text.');
		if (signal?.aborted) throw new DOMException('Synthesis was aborted.', 'AbortError');

		const requestId = crypto.randomUUID();
		const cancel = () => {
			void invoke(`${COMMAND}cancel_synthesis`, { payload: { requestId } });
		};
		signal?.addEventListener('abort', cancel, { once: true });

		try {
			const result = await invoke<NativeSynthesisResult>(`${COMMAND}synthesize`, {
				payload: { requestId, text: request.text, voiceId: request.voiceId }
			});
			if (signal?.aborted) throw new DOMException('Synthesis was aborted.', 'AbortError');
			this.onmetrics?.({ ...result.metrics, durationSeconds: result.durationSeconds });
			return {
				bytes: decodeBase64(result.audioBase64),
				mediaType: result.mediaType,
				durationSeconds: result.durationSeconds
			};
		} catch (reason) {
			if (signal?.aborted) throw new DOMException('Synthesis was aborted.', 'AbortError');
			throw reason;
		} finally {
			signal?.removeEventListener('abort', cancel);
		}
	}
}
