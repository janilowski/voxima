export type TtsSettingValue = string | number | boolean;

export type TtsRequest = {
	text: string;
	language: string;
	modelId: string;
	voiceId: string;
	outputFormat: string;
	settings?: Readonly<Record<string, TtsSettingValue>>;
};

export type TtsProfile = Omit<TtsRequest, 'text' | 'language'> & {
	language?: string;
};

export type TtsResult = {
	bytes: Uint8Array<ArrayBuffer>;
	mediaType: string;
	durationSeconds?: number;
};

export interface TtsProvider {
	readonly id: string;
	readonly name: string;
	readonly chunkOptions?: SpeechChunkOptions;

	synthesize(request: TtsRequest, signal?: AbortSignal): Promise<TtsResult>;
}
import type { SpeechChunkOptions } from '$lib/speech/chunks';
