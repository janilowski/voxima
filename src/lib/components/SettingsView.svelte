<script lang="ts">
	import type { AudioCacheStats } from '$lib/storage/library';
	import type { KokoroModelStatus, KokoroSynthesisReport } from '$lib/tts/kokoro-litert';
	import CheckCircle from '~icons/ph/check-circle';
	import Cpu from '~icons/ph/cpu';
	import Database from '~icons/ph/database';
	import DownloadSimple from '~icons/ph/download-simple';
	import ShieldCheck from '~icons/ph/shield-check';
	import Trash from '~icons/ph/trash';
	import X from '~icons/ph/x';

	let {
		stats,
		nativeKokoro,
		modelStatus,
		modelBusy,
		lastSynthesis,
		ondownloadmodel,
		oncancelmodel,
		ondeletemodel,
		onclearcache
	}: {
		stats: AudioCacheStats;
		nativeKokoro: boolean;
		modelStatus?: KokoroModelStatus;
		modelBusy: boolean;
		lastSynthesis?: KokoroSynthesisReport;
		ondownloadmodel: () => Promise<void>;
		oncancelmodel: () => Promise<void>;
		ondeletemodel: () => Promise<void>;
		onclearcache: () => Promise<void>;
	} = $props();

	let clearing = $state(false);

	const sizeFormatter = new Intl.NumberFormat(undefined, {
		style: 'unit',
		unit: 'megabyte',
		maximumFractionDigits: 1
	});
	const downloadPercent = $derived(
		modelStatus && modelStatus.totalBytes > 0
			? Math.min(100, (modelStatus.downloadedBytes / modelStatus.totalBytes) * 100)
			: 0
	);
	const modelInProgress = $derived(
		modelStatus?.phase === 'downloading' || modelStatus?.phase === 'verifying'
	);
	const realTimeFactor = $derived(
		lastSynthesis
			? lastSynthesis.totalMs / 1000 / Math.max(lastSynthesis.durationSeconds, 0.001)
			: 0
	);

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
			<div class="section-icon"><Cpu class="icon" /></div>
			<div class="section-copy">
				<h2>On-device voice</h2>
				<p>
					{nativeKokoro
						? 'Kokoro runs locally through LiteRT. Text and generated speech stay on this device.'
						: 'The browser build uses test tones. Install the Android app to run Kokoro through LiteRT.'}
				</p>
				<div class="selected-provider">
					<div>
						<strong>{nativeKokoro ? 'Kokoro 82M · af_heart' : 'Browser test audio'}</strong>
						<span
							>{nativeKokoro ? 'English · CPU · LiteRT' : 'Local WAV tones · no speech model'}</span
						>
					</div>
					{#if !nativeKokoro || modelStatus?.phase === 'ready'}
						<CheckCircle class="icon" aria-label="Ready" />
					{/if}
				</div>

				{#if nativeKokoro}
					<div class="model-install" aria-live="polite">
						<div class="model-status-row">
							<div>
								<strong>
									{modelStatus?.phase === 'ready'
										? 'Model ready'
										: modelStatus?.phase === 'verifying'
											? 'Verifying download'
											: modelStatus?.phase === 'downloading'
												? 'Downloading model'
												: modelStatus?.phase === 'error'
													? 'Download needs attention'
													: 'Model not installed'}
								</strong>
								<span>
									{modelStatus
										? `${sizeFormatter.format(modelStatus.downloadedBytes / 1_000_000)} of ${sizeFormatter.format(modelStatus.totalBytes / 1_000_000)}`
										: 'Checking device storage…'}
								</span>
							</div>
							{#if modelStatus?.phase === 'ready'}
								<button
									class="secondary-action"
									type="button"
									onclick={ondeletemodel}
									disabled={modelBusy}
								>
									<Trash class="icon" /> Remove
								</button>
							{:else if modelInProgress}
								<button
									class="secondary-action"
									type="button"
									onclick={oncancelmodel}
									disabled={modelBusy}
								>
									<X class="icon" /> Cancel
								</button>
							{:else}
								<button
									class="primary-action"
									type="button"
									onclick={ondownloadmodel}
									disabled={modelBusy || !modelStatus}
								>
									<DownloadSimple class="icon" />
									{modelStatus?.downloadedBytes ? 'Resume' : 'Download'}
								</button>
							{/if}
						</div>
						{#if modelInProgress}
							<progress max="100" value={downloadPercent}>{Math.round(downloadPercent)}%</progress>
						{/if}
						{#if modelStatus?.error}
							<p class="model-error">{modelStatus.error}</p>
						{/if}
					</div>
					<p class="fine-print">
						This experimental path downloads pinned model files after installation, verifies each
						file, and currently supports English only. First synthesis may be slow while LiteRT
						loads the graphs.
					</p>
					{#if lastSynthesis}
						<div class="benchmark">
							<strong>Last synthesis</strong>
							<span>
								{(lastSynthesis.totalMs / 1000).toFixed(1)} s compute ·
								{lastSynthesis.durationSeconds.toFixed(1)} s audio · {realTimeFactor.toFixed(1)}×
								real time
							</span>
							<small>
								Predictor {lastSynthesis.predictorMs} ms · prosody {lastSynthesis.prosodyMs} ms · vocoder
								{lastSynthesis.vocoderMs} ms · DSP
								{lastSynthesis.sourceMs + lastSynthesis.inverseStftMs} ms
							</small>
						</div>
					{/if}
				{:else}
					<p class="fine-print">
						The browser fallback keeps importing, caching, queues, resume, and speed testable.
					</p>
				{/if}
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
	.storage-row,
	.model-status-row {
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
	.storage-row div,
	.model-status-row div {
		display: grid;
	}

	.selected-provider span,
	.storage-row span {
		font-size: 0.82rem;
	}

	.fine-print {
		font-size: 0.82rem;
	}

	.model-install {
		margin-top: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--radius-sm);
		background: var(--color-surface-muted);
	}

	.model-status-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
	}

	.model-status-row span {
		color: var(--color-ink-soft);
		font-size: 0.82rem;
		font-variant-numeric: tabular-nums;
	}

	.model-status-row button,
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

	.model-status-row .primary-action {
		border-color: var(--color-accent);
		background: var(--color-accent);
		color: var(--color-surface);
	}

	.model-status-row .primary-action:hover:not(:disabled) {
		background: var(--color-accent-strong);
	}

	.model-status-row button:disabled {
		cursor: not-allowed;
		opacity: 0.55;
	}

	progress {
		display: block;
		width: 100%;
		height: var(--space-2);
		margin-top: var(--space-3);
		border: 0;
		border-radius: var(--radius-pill);
		accent-color: var(--color-accent);
		overflow: hidden;
	}

	progress::-webkit-progress-bar {
		background: var(--color-border);
	}

	progress::-webkit-progress-value {
		background: var(--color-accent);
	}

	.model-error {
		color: var(--color-danger);
		font-size: 0.85rem;
	}

	.benchmark {
		display: grid;
		gap: var(--space-1);
		margin-top: var(--space-4);
		padding-top: var(--space-3);
		border-top: 1px solid var(--color-border);
	}

	.benchmark span,
	.benchmark small {
		color: var(--color-ink-soft);
		font-variant-numeric: tabular-nums;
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
