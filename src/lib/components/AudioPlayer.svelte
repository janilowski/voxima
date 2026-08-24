<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { ReadingDocument } from '$lib/domain/document';
	import {
		positionFromFraction,
		progressFraction,
		type ReadingProgress,
		type TextPosition
	} from '$lib/domain/progress';
	import {
		chunkFractionAtPosition,
		createSpeechChunks,
		findChunkIndex,
		positionAtChunkFraction,
		type SpeechChunk
	} from '$lib/speech/chunks';
	import type { AudioCache, CachedAudio } from '$lib/storage/library';
	import { createCacheKey } from '$lib/tts/cache-key';
	import type { TtsProfile, TtsProvider, TtsRequest } from '$lib/tts/provider';
	import FastForward from '~icons/ph/fast-forward';
	import PauseFill from '~icons/ph/pause-fill';
	import PlayFill from '~icons/ph/play-fill';
	import Rewind from '~icons/ph/rewind';
	import SkipBack from '~icons/ph/skip-back';
	import SkipForward from '~icons/ph/skip-forward';
	import SpeakerHigh from '~icons/ph/speaker-high';

	export type PlayerSeekRequest = {
		token: number;
		position: TextPosition;
	};

	type CachedChunk = {
		entry: CachedAudio;
		key: string;
		generated: boolean;
	};

	type LoadChunkOptions = {
		autoplay: boolean;
		position?: TextPosition;
		restoreAudioOffset?: boolean;
	};

	type PendingChunk = {
		index: number;
		controller: AbortController;
		promise: Promise<CachedChunk>;
	};

	let {
		document,
		initialProgress,
		cache,
		provider,
		profile,
		seekRequest,
		onprogress,
		oncachechange
	}: {
		document: ReadingDocument;
		initialProgress: ReadingProgress;
		cache: AudioCache;
		provider: TtsProvider;
		profile: TtsProfile;
		seekRequest?: PlayerSeekRequest;
		onprogress: (progress: ReadingProgress) => void;
		oncachechange: () => void;
	} = $props();

	const chunks = untrack(() => createSpeechChunks(document, provider.chunkOptions));
	let audio: HTMLAudioElement;
	let chunkIndex = $state(
		untrack(() => Math.max(0, findChunkIndex(chunks, initialProgress.position)))
	);
	let activated = $state(false);
	let loading = $state(false);
	let playing = $state(false);
	let currentTime = $state(0);
	let duration = $state(0);
	let playbackRate = $state(1);
	let currentCacheKey = $state('');
	let lookaheadReady = $state(false);
	let error = $state('');
	let textPosition = $state(untrack(() => initialProgress.position));
	let lastSeekToken = -1;
	let generation = 0;
	let currentAbort: AbortController | undefined;
	let lookahead: PendingChunk | undefined;
	let objectUrl: string | undefined;
	let lastProgressSave = 0;

	const currentChunk = $derived(chunks[chunkIndex]);
	const currentSection = $derived(
		document.sections.find((section) => section.id === currentChunk?.sectionId)
	);
	const currentTextFraction = $derived(
		activated && currentChunk && duration > 0
			? progressFraction(
					document,
					positionAtChunkFraction(document, currentChunk, currentTime / duration)
				)
			: progressFraction(document, textPosition)
	);

	$effect(() => {
		const request = seekRequest;
		if (!request || request.token === lastSeekToken) return;
		lastSeekToken = request.token;
		void seekToPosition(request.position);
	});

	onMount(() => {
		return () => {
			persistProgress(true);
			generation += 1;
			currentAbort?.abort();
			lookahead?.controller.abort();
			audio?.pause();
			if (objectUrl) URL.revokeObjectURL(objectUrl);
		};
	});

	function ttsRequest(chunk: SpeechChunk): TtsRequest {
		return {
			text: chunk.text,
			language: profile.language ?? document.language ?? 'und',
			modelId: profile.modelId,
			voiceId: profile.voiceId,
			outputFormat: profile.outputFormat,
			settings: profile.settings
		};
	}

	async function cachedAudio(chunk: SpeechChunk, signal: AbortSignal): Promise<CachedChunk> {
		const request = ttsRequest(chunk);
		const key = await createCacheKey(provider, request);
		if (signal.aborted) throw new DOMException('Audio request was aborted.', 'AbortError');

		const cached = await cache.getAudio(key, document.id);
		if (cached) return { entry: cached, key, generated: false };

		const result = await provider.synthesize(request, signal);
		if (signal.aborted) throw new DOMException('Audio request was aborted.', 'AbortError');
		const entry = await cache.putAudio(key, document.id, result);
		return { entry, key, generated: true };
	}

	function waitForMetadata(element: HTMLAudioElement, signal: AbortSignal): Promise<void> {
		if (element.readyState >= HTMLMediaElement.HAVE_METADATA) return Promise.resolve();

		return new Promise((resolve, reject) => {
			const cleanup = () => {
				element.removeEventListener('loadedmetadata', loaded);
				element.removeEventListener('error', failed);
				signal.removeEventListener('abort', aborted);
			};
			const loaded = () => {
				cleanup();
				resolve();
			};
			const failed = () => {
				cleanup();
				reject(new Error('The generated audio could not be loaded.'));
			};
			const aborted = () => {
				cleanup();
				reject(new DOMException('Audio loading was aborted.', 'AbortError'));
			};

			element.addEventListener('loadedmetadata', loaded, { once: true });
			element.addEventListener('error', failed, { once: true });
			signal.addEventListener('abort', aborted, { once: true });
		});
	}

	async function loadChunk(index: number, options: LoadChunkOptions): Promise<boolean> {
		const chunk = chunks[index];
		if (!chunk || !audio) return false;
		const requestedPosition = options.position ?? chunk.range.start;
		const restoreCandidate =
			options.restoreAudioOffset &&
			initialProgress.position.sectionId === requestedPosition.sectionId &&
			initialProgress.position.blockIndex === requestedPosition.blockIndex &&
			initialProgress.position.textOffset === requestedPosition.textOffset
				? initialProgress.audio
				: undefined;

		const requestGeneration = ++generation;
		const promotedLookahead = lookahead?.index === index ? lookahead : undefined;
		currentAbort?.abort();
		if (lookahead && lookahead !== promotedLookahead) lookahead.controller.abort();
		lookahead = undefined;
		currentAbort = promotedLookahead?.controller ?? new AbortController();
		lookaheadReady = false;
		loading = true;
		error = '';
		audio.pause();
		if (objectUrl) URL.revokeObjectURL(objectUrl);
		objectUrl = undefined;
		audio.removeAttribute('src');
		audio.load();
		playing = false;
		chunkIndex = index;
		textPosition = requestedPosition;
		currentTime = 0;
		duration = 0;
		currentCacheKey = '';
		onprogress({
			documentId: document.id,
			position: requestedPosition,
			updatedAt: new Date().toISOString()
		});
		lastProgressSave = 0;

		try {
			const cached = await (promotedLookahead?.promise ?? cachedAudio(chunk, currentAbort.signal));
			if (requestGeneration !== generation) return false;

			objectUrl = URL.createObjectURL(cached.entry.blob);
			currentCacheKey = cached.key;
			audio.src = objectUrl;
			audio.playbackRate = playbackRate;
			audio.load();
			await waitForMetadata(audio, currentAbort.signal);
			if (requestGeneration !== generation) return false;

			duration = Number.isFinite(audio.duration)
				? audio.duration
				: (cached.entry.durationSeconds ?? 0);
			const canRestoreAudioOffset =
				restoreCandidate?.chunkId === chunk.id && restoreCandidate.cacheKey === cached.key;
			audio.currentTime = canRestoreAudioOffset
				? Math.min(restoreCandidate.offsetSeconds, duration || 0)
				: duration * chunkFractionAtPosition(document, chunk, requestedPosition);
			currentTime = audio.currentTime;
			textPosition = requestedPosition;
			loading = false;
			if (cached.generated) oncachechange();
			void prepareLookahead(index + 1, requestGeneration);

			if (options.autoplay) {
				try {
					await audio.play();
				} catch {
					if (requestGeneration === generation) {
						error = 'Audio is ready. Tap play once more to start it.';
					}
				}
			}
			return requestGeneration === generation;
		} catch (reason) {
			if (requestGeneration !== generation) return false;
			if (reason instanceof DOMException && reason.name === 'AbortError') return false;
			if (objectUrl) URL.revokeObjectURL(objectUrl);
			objectUrl = undefined;
			audio.removeAttribute('src');
			audio.load();
			currentCacheKey = '';
			currentTime = 0;
			duration = 0;
			loading = false;
			error = reason instanceof Error ? reason.message : 'Audio could not be prepared.';
			return false;
		}
	}

	async function prepareLookahead(index: number, requestGeneration: number): Promise<void> {
		const chunk = chunks[index];
		if (!chunk) return;

		const controller = new AbortController();
		const pending: PendingChunk = {
			index,
			controller,
			promise: cachedAudio(chunk, controller.signal)
		};
		lookahead = pending;
		try {
			const cached = await pending.promise;
			if (lookahead !== pending || requestGeneration !== generation) return;
			lookaheadReady = true;
			if (cached.generated) oncachechange();
		} catch (reason) {
			if (lookahead === pending) lookahead = undefined;
			if (
				requestGeneration === generation &&
				!(reason instanceof DOMException && reason.name === 'AbortError')
			) {
				lookaheadReady = false;
			}
		}
	}

	async function togglePlayback() {
		if (loading || chunks.length === 0) return;

		if (!activated || !audio.src) {
			activated = true;
			await loadChunk(chunkIndex, {
				autoplay: true,
				position: textPosition,
				restoreAudioOffset: true
			});
			return;
		}

		if (audio.paused) {
			error = '';
			try {
				await audio.play();
			} catch {
				error = 'Playback could not start in this browser.';
			}
		} else {
			audio.pause();
		}
	}

	async function seekBy(seconds: number) {
		if (!activated || !audio.src || loading) return;
		const wasPlaying = !audio.paused;
		let target = audio.currentTime + seconds;
		let targetIndex = chunkIndex;

		while (target < 0 && targetIndex > 0) {
			targetIndex -= 1;
			if (!(await loadChunk(targetIndex, { autoplay: false }))) return;
			target += duration;
		}

		while (target > duration && targetIndex < chunks.length - 1) {
			target -= duration;
			targetIndex += 1;
			if (!(await loadChunk(targetIndex, { autoplay: false }))) return;
		}

		audio.currentTime = Math.max(0, Math.min(target, duration));
		currentTime = audio.currentTime;
		textPosition = positionAtChunkFraction(
			document,
			chunks[chunkIndex],
			duration > 0 ? currentTime / duration : 0
		);
		persistProgress(true);
		if (wasPlaying) {
			try {
				await audio.play();
			} catch {
				error = 'Playback could not resume after seeking.';
			}
		}
	}

	async function seekToPosition(position: TextPosition) {
		const index = Math.max(0, findChunkIndex(chunks, position));
		if (activated) {
			await loadChunk(index, { autoplay: playing, position });
		} else {
			chunkIndex = index;
			textPosition = position;
			onprogress({ documentId: document.id, position, updatedAt: new Date().toISOString() });
		}
	}

	function seekOverall(event: Event) {
		const value = Number((event.currentTarget as HTMLInputElement).value);
		void seekToPosition(positionFromFraction(document, value / 1000));
	}

	function seekSection(direction: -1 | 1) {
		if (!currentChunk) return;
		const sectionIndex = document.sections.findIndex(
			(section) => section.id === currentChunk.sectionId
		);
		const section = document.sections[sectionIndex + direction];
		if (!section?.blocks.length) return;
		void seekToPosition({ sectionId: section.id, blockIndex: 0, textOffset: 0 });
	}

	function changePlaybackRate() {
		if (audio) audio.playbackRate = playbackRate;
	}

	function persistProgress(force: boolean) {
		if (!currentChunk) return;
		const now = Date.now();
		if (!force && now - lastProgressSave < 2_000) return;
		lastProgressSave = now;
		const fraction = duration > 0 ? currentTime / duration : 0;
		const position =
			activated && !loading && duration > 0
				? positionAtChunkFraction(document, currentChunk, fraction)
				: textPosition;
		textPosition = position;
		onprogress({
			documentId: document.id,
			position,
			audio:
				!loading && currentCacheKey
					? {
							chunkId: currentChunk.id,
							cacheKey: currentCacheKey,
							offsetSeconds: currentTime
						}
					: undefined,
			updatedAt: new Date().toISOString()
		});
	}

	function handleTimeUpdate() {
		currentTime = audio.currentTime;
		duration = Number.isFinite(audio.duration) ? audio.duration : duration;
		persistProgress(false);
	}

	function handlePause() {
		playing = false;
		if (!loading) persistProgress(true);
	}

	async function handleEnded() {
		persistProgress(true);
		if (chunkIndex < chunks.length - 1) {
			await loadChunk(chunkIndex + 1, { autoplay: true });
		}
	}

	function formatTime(seconds: number): string {
		if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
		const minutes = Math.floor(seconds / 60);
		return `${minutes}:${Math.floor(seconds % 60)
			.toString()
			.padStart(2, '0')}`;
	}
</script>

<audio
	bind:this={audio}
	preload="metadata"
	onplay={() => (playing = true)}
	onpause={handlePause}
	ontimeupdate={handleTimeUpdate}
	onended={handleEnded}
></audio>

<section class="player" aria-label="Audio player">
	<div class="player-copy">
		<span class="provider-mark" aria-hidden="true"><SpeakerHigh class="icon" /></span>
		<div>
			<strong>{currentSection?.title || document.title}</strong>
			<span>
				{loading
					? 'Generating this chunk…'
					: lookaheadReady
						? 'Next chunk ready'
						: activated
							? `${provider.name} · preparing ahead`
							: `${provider.name} · ready on play`}
			</span>
		</div>
	</div>

	<div class="timeline">
		<input
			type="range"
			min="0"
			max="1000"
			value={Math.round(currentTextFraction * 1000)}
			onchange={seekOverall}
			aria-label="Document position"
			style={`--progress: ${currentTextFraction * 100}%`}
		/>
		<div class="timeline-meta">
			<span>{Math.round(currentTextFraction * 100)}%</span>
			<span
				>{activated ? `${formatTime(currentTime)} / ${formatTime(duration)}` : 'Not started'}</span
			>
		</div>
	</div>

	<div class="controls">
		<button
			class="chapter-button"
			type="button"
			aria-label="Previous section"
			onclick={() => seekSection(-1)}
			disabled={!currentChunk || document.sections[0]?.id === currentChunk.sectionId}
		>
			<SkipBack class="icon" />
		</button>
		<button
			class="seek-button"
			type="button"
			aria-label="Back 15 seconds"
			onclick={() => seekBy(-15)}
			disabled={!activated || loading}
		>
			<Rewind class="icon" />
			<span>15</span>
		</button>
		<button
			class="play-button"
			type="button"
			aria-label={playing ? 'Pause' : 'Play'}
			onclick={togglePlayback}
			disabled={loading || chunks.length === 0}
		>
			{#if loading}
				<span class="spinner" aria-hidden="true"></span>
			{:else if playing}
				<PauseFill class="icon" />
			{:else}
				<PlayFill class="icon play-icon" />
			{/if}
		</button>
		<button
			class="seek-button"
			type="button"
			aria-label="Forward 15 seconds"
			onclick={() => seekBy(15)}
			disabled={!activated || loading}
		>
			<FastForward class="icon" />
			<span>15</span>
		</button>
		<button
			class="chapter-button"
			type="button"
			aria-label="Next section"
			onclick={() => seekSection(1)}
			disabled={!currentChunk || document.sections.at(-1)?.id === currentChunk.sectionId}
		>
			<SkipForward class="icon" />
		</button>
	</div>

	<label class="speed-control">
		<span class="sr-only">Playback speed</span>
		<select bind:value={playbackRate} onchange={changePlaybackRate}>
			<option value={0.75}>0.75×</option>
			<option value={1}>1×</option>
			<option value={1.25}>1.25×</option>
			<option value={1.5}>1.5×</option>
			<option value={2}>2×</option>
		</select>
	</label>

	{#if error}
		<p class="player-error" role="alert">{error}</p>
	{/if}
</section>

<style>
	audio {
		display: none;
	}

	.player {
		position: fixed;
		z-index: 30;
		inset: auto var(--space-3) max(var(--space-3), env(safe-area-inset-bottom));
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: var(--space-3) var(--space-4);
		max-width: 60rem;
		margin-inline: auto;
		padding: var(--space-3);
		border: 1px solid color-mix(in srgb, var(--color-accent) 28%, var(--color-border));
		border-radius: var(--radius-lg);
		background: color-mix(in srgb, var(--color-surface-raised) 96%, transparent);
		box-shadow: var(--shadow-player);
		backdrop-filter: blur(1rem);
	}

	.player-copy {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: var(--space-3);
	}

	.provider-mark {
		display: none;
		place-items: center;
		width: var(--size-control);
		height: var(--size-control);
		border-radius: var(--radius-sm);
		background: var(--color-accent-soft);
		color: var(--color-accent-strong);
	}

	.player-copy > div {
		display: grid;
		min-width: 0;
	}

	.player-copy strong,
	.player-copy span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.player-copy strong {
		font-size: 0.88rem;
	}

	.player-copy span {
		color: var(--color-ink-soft);
		font-size: 0.72rem;
	}

	.timeline {
		grid-column: 1 / -1;
		grid-row: 2;
	}

	.timeline input {
		width: 100%;
		height: 0.375rem;
		margin: 0;
		appearance: none;
		border-radius: var(--radius-pill);
		background: linear-gradient(
			to right,
			var(--color-accent) 0 var(--progress),
			var(--color-surface-muted) var(--progress) 100%
		);
		cursor: pointer;
	}

	.timeline input::-webkit-slider-thumb {
		width: 1rem;
		height: 1rem;
		appearance: none;
		border: 0.1875rem solid var(--color-surface-raised);
		border-radius: 50%;
		background: var(--color-accent);
		box-shadow: 0 0 0 1px var(--color-accent);
	}

	.timeline input::-moz-range-thumb {
		width: 0.75rem;
		height: 0.75rem;
		border: 0.1875rem solid var(--color-surface-raised);
		border-radius: 50%;
		background: var(--color-accent);
	}

	.timeline-meta {
		display: flex;
		justify-content: space-between;
		margin-top: var(--space-1);
		color: var(--color-ink-faint);
		font-size: 0.68rem;
	}

	.controls {
		grid-column: 1 / -1;
		grid-row: 3;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
	}

	.controls button {
		display: grid;
		place-items: center;
		border: 0;
		border-radius: var(--radius-pill);
		background: transparent;
		cursor: pointer;
	}

	.controls button:hover:not(:disabled) {
		background: var(--color-surface-muted);
	}

	.controls button:disabled {
		cursor: not-allowed;
		opacity: 0.35;
	}

	.chapter-button,
	.seek-button {
		width: var(--size-control);
		height: var(--size-control);
		color: var(--color-ink-soft);
	}

	.seek-button {
		position: relative;
	}

	.seek-button span {
		position: absolute;
		font-size: 0.55rem;
		font-weight: 800;
	}

	.play-button {
		width: var(--size-control-lg);
		height: var(--size-control-lg);
		background: var(--color-accent) !important;
		color: white;
		font-size: 1.35rem;
	}

	.play-button:hover:not(:disabled) {
		background: var(--color-accent-strong) !important;
	}

	:global(.play-icon) {
		transform: translateX(0.1em);
	}

	.spinner {
		width: 1.25rem;
		height: 1.25rem;
		border: 0.1875rem solid rgba(255, 255, 255, 0.35);
		border-top-color: white;
		border-radius: 50%;
		animation: spin 800ms linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(1turn);
		}
	}

	.speed-control {
		grid-column: 2;
		grid-row: 1;
	}

	.speed-control select {
		min-height: 2.25rem;
		padding: var(--space-1) var(--space-2);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-pill);
		background: var(--color-surface);
		color: var(--color-ink);
		font-size: 0.78rem;
		font-weight: 700;
	}

	.player-error {
		grid-column: 1 / -1;
		margin: 0;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-sm);
		background: var(--color-danger-soft);
		color: var(--color-danger);
		font-size: 0.78rem;
	}

	@media (min-width: 46rem) {
		.player {
			inset-inline: var(--space-5);
			grid-template-columns: minmax(10rem, 1fr) minmax(14rem, 2fr) auto minmax(10rem, 1fr);
			gap: var(--space-4);
			padding: var(--space-3) var(--space-4);
		}

		.provider-mark {
			display: grid;
		}

		.timeline {
			grid-column: 2;
			grid-row: 1;
		}

		.controls {
			grid-column: 3;
			grid-row: 1;
		}

		.chapter-button {
			display: none !important;
		}

		.speed-control {
			grid-column: 4;
			justify-self: end;
		}

		.player-error {
			grid-row: 2;
		}
	}
</style>
