<script lang="ts">
	import { untrack } from 'svelte';
	import type { ReadingDocument } from '$lib/domain/document';
	import type { ReadingProgress, TextPosition } from '$lib/domain/progress';
	import type { AudioCache } from '$lib/storage/library';
	import type { TtsProfile, TtsProvider } from '$lib/tts/provider';
	import AudioPlayer, { type PlayerSeekRequest } from './AudioPlayer.svelte';
	import CaretDown from '~icons/ph/caret-down';
	import CaretLeft from '~icons/ph/caret-left';
	import SpeakerHigh from '~icons/ph/speaker-high';
	import Trash from '~icons/ph/trash';

	let {
		document,
		initialProgress,
		cache,
		provider,
		profile,
		onback,
		onprogress,
		onclearcache,
		oncachechange
	}: {
		document: ReadingDocument;
		initialProgress: ReadingProgress;
		cache: AudioCache;
		provider: TtsProvider;
		profile: TtsProfile;
		onback: () => void;
		onprogress: (progress: ReadingProgress) => void;
		onclearcache: () => Promise<void>;
		oncachechange: () => void;
	} = $props();

	let progress = $state(untrack(() => initialProgress));
	let sectionId = $state(untrack(() => initialProgress.position.sectionId));
	let seekRequest = $state<PlayerSeekRequest>();
	let seekToken = 0;
	let clearing = $state(false);
	let cacheMessage = $state('');

	const section = $derived(
		document.sections.find((candidate) => candidate.id === sectionId) ?? document.sections[0]
	);

	function updateProgress(nextProgress: ReadingProgress) {
		progress = nextProgress;
		sectionId = nextProgress.position.sectionId;
		onprogress(nextProgress);
	}

	function requestSeek(position: TextPosition) {
		seekRequest = { token: ++seekToken, position };
	}

	function changeSection(event: Event) {
		const requestedId = (event.currentTarget as HTMLSelectElement).value;
		const requestedSection = document.sections.find((candidate) => candidate.id === requestedId);
		if (!requestedSection?.blocks.length) return;
		sectionId = requestedId;
		requestSeek({ sectionId: requestedId, blockIndex: 0, textOffset: 0 });
	}

	async function clearBookAudio() {
		if (clearing) return;
		clearing = true;
		cacheMessage = '';
		await onclearcache();
		cacheMessage = 'Generated audio for this document was cleared.';
		clearing = false;
	}
</script>

<div class="reader-view">
	<header class="reader-header">
		<button class="back-button" type="button" onclick={onback}>
			<CaretLeft class="icon" />
			<span>Library</span>
		</button>

		<div class="document-identity">
			<strong>{document.title}</strong>
			{#if document.author}<span>{document.author}</span>{/if}
		</div>

		<button class="clear-button" type="button" onclick={clearBookAudio} disabled={clearing}>
			<Trash class="icon" />
			<span>{clearing ? 'Clearing…' : 'Clear audio'}</span>
		</button>
	</header>

	<main>
		<div class="chapter-picker">
			<label>
				<span class="sr-only">Current section</span>
				<select value={section?.id} onchange={changeSection}>
					{#each document.sections as option, index (option.id)}
						<option value={option.id}>{option.title || `Section ${index + 1}`}</option>
					{/each}
				</select>
				<CaretDown class="icon" aria-hidden="true" />
			</label>
		</div>

		{#if cacheMessage}
			<p class="cache-message" role="status">{cacheMessage}</p>
		{/if}

		{#if section}
			<article aria-label={section.title || document.title}>
				{#each section.blocks as block, blockIndex (`${section.id}:${blockIndex}`)}
					<div
						class="reading-block"
						class:current={progress.position.sectionId === section.id &&
							progress.position.blockIndex === blockIndex}
					>
						<button
							class="listen-here"
							type="button"
							aria-label={`Listen from ${block.type === 'heading' ? 'heading' : 'this passage'}`}
							onclick={() => requestSeek({ sectionId: section.id, blockIndex, textOffset: 0 })}
						>
							<SpeakerHigh class="icon" />
						</button>

						{#if block.type === 'heading'}
							<h2>{block.text}</h2>
						{:else if block.type === 'quote'}
							<blockquote>{block.text}</blockquote>
						{:else}
							<p>{block.text}</p>
						{/if}
					</div>
				{/each}
			</article>
		{/if}
	</main>

	<AudioPlayer
		{document}
		{initialProgress}
		{cache}
		{provider}
		{profile}
		{seekRequest}
		onprogress={updateProgress}
		{oncachechange}
	/>
</div>

<style>
	.reader-view {
		min-height: 100vh;
		padding-bottom: 12rem;
		background: var(--color-surface);
	}

	.reader-header {
		position: sticky;
		z-index: 10;
		top: 0;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: var(--space-3);
		min-height: 4.5rem;
		padding: max(var(--space-3), env(safe-area-inset-top)) var(--space-3) var(--space-3);
		border-bottom: 1px solid var(--color-border);
		background: color-mix(in srgb, var(--color-surface) 94%, transparent);
		backdrop-filter: blur(1rem);
	}

	.back-button,
	.clear-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		min-height: var(--size-control);
		border-radius: var(--radius-pill);
		font-weight: 700;
		cursor: pointer;
	}

	.back-button {
		padding: var(--space-2) var(--space-3);
		border: 0;
		background: transparent;
	}

	.back-button:hover {
		background: var(--color-surface-muted);
	}

	.clear-button {
		width: var(--size-control);
		padding: var(--space-2);
		border: 1px solid var(--color-border);
		background: var(--color-surface);
		color: var(--color-ink-soft);
	}

	.clear-button span {
		display: none;
	}

	.clear-button:hover:not(:disabled) {
		border-color: color-mix(in srgb, var(--color-danger) 35%, var(--color-border));
		background: var(--color-danger-soft);
		color: var(--color-danger);
	}

	.clear-button:disabled {
		cursor: not-allowed;
		opacity: 0.55;
	}

	.document-identity {
		display: grid;
		min-width: 0;
		justify-items: center;
	}

	.document-identity strong,
	.document-identity span {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.document-identity strong {
		font-family: var(--font-reading);
		font-size: 1rem;
	}

	.document-identity span {
		color: var(--color-ink-soft);
		font-size: 0.72rem;
	}

	main {
		width: min(100%, var(--reader-width));
		margin-inline: auto;
		padding: var(--space-5) var(--space-4) var(--space-7);
	}

	.chapter-picker {
		display: flex;
		justify-content: center;
		margin-bottom: var(--space-6);
	}

	.chapter-picker label {
		position: relative;
		display: inline-flex;
		align-items: center;
	}

	.chapter-picker select {
		max-width: min(82vw, 28rem);
		min-height: var(--size-control);
		padding: var(--space-2) var(--space-7) var(--space-2) var(--space-4);
		appearance: none;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-pill);
		background: var(--color-surface-muted);
		color: var(--color-ink);
		font-weight: 700;
		text-overflow: ellipsis;
		cursor: pointer;
	}

	.chapter-picker :global(.icon) {
		position: absolute;
		right: var(--space-3);
		pointer-events: none;
	}

	.cache-message {
		margin: 0 0 var(--space-5);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-sm);
		background: var(--color-accent-soft);
		color: var(--color-accent-strong);
		font-size: 0.85rem;
		text-align: center;
	}

	article {
		display: grid;
		gap: var(--space-4);
	}

	.reading-block {
		position: relative;
		padding-right: var(--space-7);
		border-radius: var(--radius-sm);
		transition:
			background var(--transition-medium),
			box-shadow var(--transition-medium);
	}

	.reading-block.current {
		background: linear-gradient(90deg, var(--color-highlight-soft), transparent 82%);
		box-shadow: -0.25rem 0 0 var(--color-highlight);
	}

	h2,
	p,
	blockquote {
		margin: 0;
		padding: var(--space-1) var(--space-2);
		font-family: var(--font-reading);
		font-size: clamp(1.16rem, 3vw, 1.32rem);
		line-height: 1.72;
		text-wrap: pretty;
	}

	h2 {
		margin-top: var(--space-5);
		font-size: clamp(1.65rem, 5vw, 2.25rem);
		font-weight: 680;
		line-height: 1.18;
		letter-spacing: -0.035em;
	}

	blockquote {
		padding-left: var(--space-4);
		border-left: 0.1875rem solid var(--color-highlight);
		color: var(--color-ink-soft);
		font-style: italic;
	}

	.listen-here {
		position: absolute;
		z-index: 1;
		top: var(--space-1);
		right: var(--space-1);
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border: 0;
		border-radius: var(--radius-pill);
		background: transparent;
		color: var(--color-ink-faint);
		cursor: pointer;
	}

	.listen-here:hover {
		background: var(--color-accent-soft);
		color: var(--color-accent-strong);
	}

	@media (min-width: 42rem) {
		.reader-view {
			padding-bottom: 8rem;
		}

		.reader-header {
			padding-inline: var(--space-5);
		}

		.clear-button {
			width: auto;
			padding-inline: var(--space-3);
		}

		.clear-button span {
			display: inline;
		}

		main {
			padding: var(--space-7) var(--space-5) var(--space-8);
		}

		.listen-here {
			right: 100%;
			display: none;
		}

		.reading-block {
			padding-right: 0;
		}

		.reading-block:hover .listen-here,
		.listen-here:focus-visible,
		.reading-block.current .listen-here {
			display: grid;
		}
	}
</style>
