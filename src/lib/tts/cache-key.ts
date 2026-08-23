import type { TtsProvider, TtsRequest, TtsSettingValue } from './provider';

function canonicalSettings(
	settings: Readonly<Record<string, TtsSettingValue>> | undefined
): Record<string, TtsSettingValue> {
	const canonical: Record<string, TtsSettingValue> = {};

	for (const key of Object.keys(settings ?? {}).sort()) {
		const value = settings?.[key];
		if (typeof value === 'number' && !Number.isFinite(value)) {
			throw new Error(`TTS setting "${key}" must be a finite number.`);
		}
		if (value === undefined) {
			throw new Error(`TTS setting "${key}" cannot be undefined.`);
		}
		canonical[key] = value;
	}

	return canonical;
}

export async function createCacheKey(
	provider: string | Pick<TtsProvider, 'id'>,
	request: TtsRequest
): Promise<string> {
	const providerId = typeof provider === 'string' ? provider : provider.id;
	const canonicalRequest = JSON.stringify({
		version: 1,
		providerId,
		text: request.text.normalize('NFC'),
		language: request.language,
		modelId: request.modelId,
		voiceId: request.voiceId,
		outputFormat: request.outputFormat,
		settings: canonicalSettings(request.settings)
	});
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalRequest));

	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
