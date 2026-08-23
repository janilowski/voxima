<script lang="ts">
	import type { AudioCacheStats } from '$lib/storage/library';
	import CheckCircle from '~icons/ph/check-circle';
	import Database from '~icons/ph/database';
	import ShieldCheck from '~icons/ph/shield-check';
	import SpeakerHigh from '~icons/ph/speaker-high';
	import Trash from '~icons/ph/trash';

	let { stats, onclearcache }: { stats: AudioCacheStats; onclearcache: () => Promise<void> } =
		$props();

	let clearing = $state(false);

	const sizeFormatter = new Intl.NumberFormat(undefined, {
		style: 'unit',
		unit: 'megabyte',
		maximumFractionDigits: 1
	});

	async function clearCache() {
		if (clearing || stats.entries === 0) return;
		clearing = true;
		await onclearcache();
		clearing = false;
	}
</script>

<div class="settings-view">
	<header>
		<h1>Settings</h1>
		<p>Playback and storage stay deliberately simple in this first local build.</p>
	</header>

	<div class="settings-grid">
		<section>
			<div class="section-icon"><SpeakerHigh class="icon" /></div>
			<div class="section-copy">
				<h2>Speech provider</h2>
				<p>Provider-neutral audio is enabled with the built-in offline mock.</p>
				<div class="selected-provider">
					<div>
						<strong>Voxima demo tones</strong>
						<span>Local WAV · no text leaves this device</span>
					</div>
					<CheckCircle class="icon" aria-label="Selected" />
				</div>
				<p class="fine-print">
					The mock makes caching, queues, resume, and speed testable. It is not a human voice.
				</p>
			</div>
		</section>

		<section>
			<div class="section-icon"><Database class="icon" /></div>
			<div class="section-copy">
				<h2>Generated audio</h2>
				<p>Audio chunks are cached in IndexedDB and can be reused after restart.</p>
				<div class="storage-row">
					<div>
						<strong>{stats.entries} {stats.entries === 1 ? 'chunk' : 'chunks'}</strong>
						<span>{sizeFormatter.format(stats.bytes / 1_000_000)}</span>
					</div>
					<button type="button" onclick={clearCache} disabled={clearing || stats.entries === 0}>
						<Trash class="icon" />
						{clearing ? 'Clearing…' : 'Clear all'}
					</button>
				</div>
			</div>
		</section>

		<section>
			<div class="section-icon"><ShieldCheck class="icon" /></div>
			<div class="section-copy">
				<h2>Local by default</h2>
				<p>
					Documents, reading progress, and generated demo audio remain in the current browser or
					Tauri app. Voxima has no account and no server.
				</p>
			</div>
		</section>
	</div>
</div>

<style>
	.settings-view {
		width: min(100%, 52rem);
		margin-inline: auto;
		padding: var(--space-5) var(--space-4) calc(var(--space-8) + var(--space-7));
	}

	header {
		margin-bottom: var(--space-7);
	}

	h1,
	h2,
	p {
		margin: 0;
	}

	h1 {
		font-size: clamp(2rem, 7vw, 3.25rem);
		line-height: 1.04;
		letter-spacing: -0.055em;
	}

	header p,
	section p,
	.selected-provider span,
	.storage-row span {
		color: var(--color-ink-soft);
	}

	header p {
		max-width: 38rem;
		margin-top: var(--space-2);
		font-size: 1.05rem;
	}

	.settings-grid {
		display: grid;
		gap: var(--space-4);
	}

	section {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--space-4);
		padding: var(--space-5);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		background: var(--color-surface);
		box-shadow: 0 0.25rem 1rem rgba(27, 39, 35, 0.035);
	}

	.section-icon {
		display: grid;
		place-items: center;
		width: var(--size-control);
		height: var(--size-control);
		border-radius: var(--radius-sm);
		background: var(--color-accent-soft);
		color: var(--color-accent-strong);
		font-size: 1.25rem;
	}

	.section-copy {
		min-width: 0;
	}

	h2 {
		font-size: 1.15rem;
		letter-spacing: -0.02em;
	}

	section p {
		margin-top: var(--space-1);
	}

	.selected-provider,
	.storage-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		margin-top: var(--space-4);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-sm);
		background: var(--color-surface-muted);
	}

	.selected-provider {
		border: 1px solid color-mix(in srgb, var(--color-accent) 40%, var(--color-border));
		background: var(--color-accent-soft);
		color: var(--color-accent-strong);
	}

	.selected-provider div,
	.storage-row div {
		display: grid;
	}

	.selected-provider span,
	.storage-row span {
		font-size: 0.82rem;
	}

	.fine-print {
		font-size: 0.82rem;
	}

	.storage-row button {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--size-control);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-pill);
		background: var(--color-surface);
		font-weight: 700;
		white-space: nowrap;
		cursor: pointer;
	}

	.storage-row button:hover:not(:disabled) {
		border-color: color-mix(in srgb, var(--color-danger) 35%, var(--color-border));
		background: var(--color-danger-soft);
		color: var(--color-danger);
	}

	.storage-row button:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}

	@media (min-width: 52rem) {
		.settings-view {
			padding: var(--space-7) var(--space-6) var(--space-8);
		}
	}
</style>
