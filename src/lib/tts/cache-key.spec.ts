import { describe, expect, it } from 'vitest';
import type { TtsRequest } from './provider';
import { createCacheKey } from './cache-key';

const request: TtsRequest = {
	text: 'Zażółć gęślą jaźń.',
	language: 'pl-PL',
	modelId: 'simba',
	voiceId: 'voice-1',
	outputFormat: 'mp3',
	settings: { stability: 0.5, enhance: true }
};

describe('createCacheKey', () => {
	it('is stable across setting insertion order and provider representations', async () => {
		const reordered: TtsRequest = {
			...request,
			settings: { enhance: true, stability: 0.5 }
		};

		const first = await createCacheKey('speechify', request);
		const second = await createCacheKey({ id: 'speechify' }, reordered);

		expect(first).toMatch(/^[a-f\d]{64}$/u);
		expect(second).toBe(first);
	});

	it('normalizes equivalent Unicode but changes with synthesis identity', async () => {
		const decomposed = await createCacheKey('speechify', { ...request, text: 'Cafe\u0301' });
		const composed = await createCacheKey('speechify', { ...request, text: 'Café' });
		const otherVoice = await createCacheKey('speechify', { ...request, voiceId: 'voice-2' });

		expect(decomposed).toBe(composed);
		expect(otherVoice).not.toBe(await createCacheKey('speechify', request));
	});

	it('rejects non-finite numerical settings', async () => {
		await expect(
			createCacheKey('speechify', { ...request, settings: { stability: Number.NaN } })
		).rejects.toThrow('TTS setting "stability" must be a finite number.');
	});
});
