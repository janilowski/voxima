import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { ReadingDocument } from '$lib/domain/document';
import type { AudioCache, CachedAudio } from '$lib/storage/library';
import { MockTtsProvider } from '$lib/tts/mock-provider';
import type { TtsRequest, TtsResult } from '$lib/tts/provider';
import AudioPlayer from './AudioPlayer.svelte';

function createMemoryCache() {
	const entries = new Map<string, CachedAudio>();
	const cache: AudioCache = {
		async getAudio(key) {
			return entries.get(key);
		},
		async putAudio(key, documentId, result: TtsResult) {
			const entry: CachedAudio = {
				key,
				documentIds: [documentId],
				blob: new Blob([result.bytes], { type: result.mediaType }),
				mediaType: result.mediaType,
				durationSeconds: result.durationSeconds,
				createdAt: new Date().toISOString(),
				lastAccessedAt: new Date().toISOString()
			};
			entries.set(key, entry);
			return entry;
		},
		async clearDocumentAudio() {},
		async clearAllAudio() {},
		async getAudioStats() {
			return { entries: entries.size, bytes: 0 };
		}
	};

	return { cache, entries };
}

describe('AudioPlayer', () => {
	it('synthesizes only the current chunk and one look-ahead chunk on first play', async () => {
		const paragraph = `${'A sentence with enough words for natural chunking. '.repeat(30)}End.`;
		const document: ReadingDocument = {
			schemaVersion: 1,
			id: 'player-document',
			title: 'Queue behavior',
			source: { kind: 'paste' },
			sections: [
				{
					id: 'player-section',
					blocks: [
						{ type: 'paragraph', text: paragraph },
						{ type: 'paragraph', text: paragraph }
					]
				}
			]
		};
		const { cache, entries } = createMemoryCache();
		const mock = new MockTtsProvider();
		let syntheses = 0;
		const provider = {
			id: mock.id,
			name: mock.name,
			async synthesize(request: TtsRequest, signal?: AbortSignal) {
				syntheses += 1;
				return mock.synthesize(request, signal);
			}
		};

		render(AudioPlayer, {
			document,
			initialProgress: {
				documentId: document.id,
				position: { sectionId: 'player-section', blockIndex: 0, textOffset: 0 },
				updatedAt: new Date().toISOString()
			},
			cache,
			provider,
			profile: {
				modelId: 'mock-v1',
				voiceId: 'demo-tone',
				outputFormat: 'audio/wav'
			},
			onprogress: () => {},
			oncachechange: () => {}
		});

		expect(syntheses).toBe(0);
		await page.getByRole('button', { name: 'Play' }).click();
		await expect.poll(() => syntheses, { timeout: 5_000 }).toBe(2);
		expect(entries.size).toBe(2);
	});

	it('uses canonical text position when the saved audio cache key is no longer reusable', async () => {
		const paragraph = 'A steady sentence with several spoken words. '.repeat(9).trim();
		const textOffset = Math.floor(paragraph.length * 0.75);
		const document: ReadingDocument = {
			schemaVersion: 1,
			id: 'resume-document',
			title: 'Resume behavior',
			source: { kind: 'paste' },
			sections: [
				{
					id: 'resume-section',
					blocks: [{ type: 'paragraph', text: paragraph }]
				}
			]
		};
		const { cache } = createMemoryCache();

		render(AudioPlayer, {
			document,
			initialProgress: {
				documentId: document.id,
				position: { sectionId: 'resume-section', blockIndex: 0, textOffset },
				audio: {
					chunkId: 'resume-document:speech:0',
					cacheKey: 'obsolete-provider-key',
					offsetSeconds: 0.1
				},
				updatedAt: new Date().toISOString()
			},
			cache,
			provider: new MockTtsProvider(),
			profile: {
				modelId: 'mock-v1',
				voiceId: 'new-voice',
				outputFormat: 'audio/wav'
			},
			onprogress: () => {},
			oncachechange: () => {}
		});

		await page.getByRole('button', { name: 'Play' }).click();
		const audio = window.document.querySelector('audio');
		expect(audio).not.toBeNull();
		await expect.poll(() => audio?.duration ?? 0, { timeout: 5_000 }).toBeGreaterThan(0);
		audio?.pause();
		expect((audio?.currentTime ?? 0) / (audio?.duration ?? 1)).toBeGreaterThan(0.65);
	});

	it('keeps a newer chunk loaded when an obsolete request fails late', async () => {
		const document: ReadingDocument = {
			schemaVersion: 1,
			id: 'stale-load-document',
			title: 'Stale request behavior',
			source: { kind: 'paste' },
			sections: [
				{
					id: 'first-section',
					title: 'First',
					blocks: [{ type: 'paragraph', text: 'The first section waits.' }]
				},
				{
					id: 'second-section',
					title: 'Second',
					blocks: [{ type: 'paragraph', text: 'The second section is ready.' }]
				}
			]
		};
		const { cache } = createMemoryCache();
		const mock = new MockTtsProvider();
		let syntheses = 0;
		let rejectObsolete: (reason: Error) => void = () => {};
		const provider = {
			id: 'late-failure',
			name: 'Late failure',
			async synthesize(request: TtsRequest, signal?: AbortSignal) {
				syntheses += 1;
				if (syntheses === 1) {
					return new Promise<TtsResult>((_resolve, reject) => {
						rejectObsolete = reject;
					});
				}
				return mock.synthesize(request, signal);
			}
		};

		render(AudioPlayer, {
			document,
			initialProgress: {
				documentId: document.id,
				position: { sectionId: 'first-section', blockIndex: 0, textOffset: 0 },
				updatedAt: new Date().toISOString()
			},
			cache,
			provider,
			profile: { modelId: 'mock-v1', voiceId: 'demo-tone', outputFormat: 'audio/wav' },
			onprogress: () => {},
			oncachechange: () => {}
		});

		await page.getByRole('button', { name: 'Play' }).click();
		await expect.poll(() => syntheses).toBe(1);
		await page.getByRole('button', { name: 'Next section' }).click();
		await expect.poll(() => syntheses).toBe(2);
		const audio = window.document.querySelector('audio');
		await expect.poll(() => audio?.duration ?? 0, { timeout: 5_000 }).toBeGreaterThan(0);

		rejectObsolete(new Error('Obsolete synthesis failed.'));
		await new Promise((resolve) => window.setTimeout(resolve, 50));
		expect(audio?.getAttribute('src')).toBeTruthy();
		expect(window.document.body.textContent).not.toContain('Obsolete synthesis failed.');
	});

	it('promotes an in-flight look-ahead instead of synthesizing the next chunk twice', async () => {
		const document: ReadingDocument = {
			schemaVersion: 1,
			id: 'lookahead-document',
			title: 'Look-ahead behavior',
			source: { kind: 'paste' },
			sections: [
				{
					id: 'lookahead-first',
					title: 'First',
					blocks: [{ type: 'paragraph', text: 'The current chunk.' }]
				},
				{
					id: 'lookahead-second',
					title: 'Second',
					blocks: [{ type: 'paragraph', text: 'The next chunk.' }]
				}
			]
		};
		const { cache } = createMemoryCache();
		const mock = new MockTtsProvider();
		let syntheses = 0;
		let finishLookahead = () => {};
		const provider = {
			id: 'deferred-lookahead',
			name: 'Deferred look-ahead',
			async synthesize(request: TtsRequest, signal?: AbortSignal) {
				syntheses += 1;
				if (syntheses !== 2) return mock.synthesize(request, signal);

				return new Promise<TtsResult>((resolve, reject) => {
					const abort = () => reject(new DOMException('Synthesis was aborted.', 'AbortError'));
					signal?.addEventListener('abort', abort, { once: true });
					finishLookahead = () => {
						signal?.removeEventListener('abort', abort);
						void mock.synthesize(request).then(resolve, reject);
					};
				});
			}
		};

		render(AudioPlayer, {
			document,
			initialProgress: {
				documentId: document.id,
				position: { sectionId: 'lookahead-first', blockIndex: 0, textOffset: 0 },
				updatedAt: new Date().toISOString()
			},
			cache,
			provider,
			profile: { modelId: 'mock-v1', voiceId: 'demo-tone', outputFormat: 'audio/wav' },
			onprogress: () => {},
			oncachechange: () => {}
		});

		await page.getByRole('button', { name: 'Play' }).click();
		await expect.poll(() => syntheses, { timeout: 5_000 }).toBe(2);
		await page.getByRole('button', { name: 'Next section' }).click();
		finishLookahead();

		const audio = window.document.querySelector('audio');
		await expect.poll(() => audio?.duration ?? 0, { timeout: 5_000 }).toBeGreaterThan(0);
		expect(syntheses).toBe(2);
	});
});
