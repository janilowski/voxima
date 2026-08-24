<script lang="ts">
	import { onMount } from 'svelte';
	import AppNav from '$lib/components/AppNav.svelte';
	import LibraryView from '$lib/components/LibraryView.svelte';
	import PasteImport from '$lib/components/PasteImport.svelte';
	import ReaderView from '$lib/components/ReaderView.svelte';
	import SettingsView from '$lib/components/SettingsView.svelte';
	import type { ReadingDocument } from '$lib/domain/document';
	import { clampPosition, progressFraction, type ReadingProgress } from '$lib/domain/progress';
	import { importMarkdown } from '$lib/import/markdown';
	import { importPlainText } from '$lib/import/plain-text';
	import { IndexedDbStorage } from '$lib/storage/indexed-db';
	import type { AudioCacheStats, LibraryItem } from '$lib/storage/library';
	import {
		cancelKokoroModelDownload,
		deleteKokoroModel,
		getKokoroModelStatus,
		isKokoroNativeAvailable,
		KokoroLiteRtProvider,
		startKokoroModelDownload,
		type KokoroModelStatus,
		type KokoroSynthesisReport
	} from '$lib/tts/kokoro-litert';
	import { MockTtsProvider } from '$lib/tts/mock-provider';
	import type { TtsProfile, TtsProvider } from '$lib/tts/provider';

	type AppView = 'library' | 'reader' | 'settings';
	type PasteDetails = { title: string; author: string; content: string };

	const storage = new IndexedDbStorage();
	const nativeKokoro = isKokoroNativeAvailable();
	let lastSynthesis = $state<KokoroSynthesisReport>();
	const provider: TtsProvider = nativeKokoro
		? new KokoroLiteRtProvider((report) => (lastSynthesis = report))
		: new MockTtsProvider();
	const profile: TtsProfile = {
		modelId: nativeKokoro ? 'kokoro-82m-litert-325fa6eb' : 'mock-v1',
		voiceId: nativeKokoro ? 'af_heart' : 'demo-tone',
		outputFormat: 'audio/wav',
		language: nativeKokoro ? 'en-US' : undefined
	};

	let view = $state<AppView>('library');
	let items = $state<LibraryItem[]>([]);
	let currentDocument = $state<ReadingDocument>();
	let currentProgress = $state<ReadingProgress>();
	let cacheStats = $state<AudioCacheStats>({ entries: 0, bytes: 0 });
	let loading = $state(true);
	let pasteOpen = $state(false);
	let notice = $state('');
	let error = $state('');
	let modelStatus = $state<KokoroModelStatus>();
	let modelActionPending = $state(false);
	let modelPoll: ReturnType<typeof setInterval> | undefined;

	onMount(() => {
		void initialize();
		return () => {
			if (modelPoll) clearInterval(modelPoll);
			void storage.close();
		};
	});

	async function initialize() {
		loading = true;
		error = '';
		try {
			await Promise.all([refreshLibrary(), refreshCacheStats(), refreshModelStatus()]);
		} catch (reason) {
			error = reason instanceof Error ? reason.message : 'Local storage could not be opened.';
		} finally {
			loading = false;
		}
	}

	async function refreshModelStatus() {
		if (!nativeKokoro) return;
		modelStatus = await getKokoroModelStatus();
		if (modelStatus.phase !== 'downloading' && modelStatus.phase !== 'verifying' && modelPoll) {
			clearInterval(modelPoll);
			modelPoll = undefined;
		}
	}

	function pollModelStatus() {
		if (modelPoll) return;
		modelPoll = setInterval(() => {
			void refreshModelStatus().catch((reason: unknown) => {
				error = reason instanceof Error ? reason.message : 'Model status could not be read.';
			});
		}, 750);
	}

	async function startModelDownload() {
		modelActionPending = true;
		error = '';
		try {
			modelStatus = await startKokoroModelDownload();
			pollModelStatus();
		} catch (reason) {
			error =
				reason instanceof Error ? reason.message : 'The Kokoro model download could not start.';
		} finally {
			modelActionPending = false;
		}
	}

	async function cancelModelDownload() {
		modelActionPending = true;
		try {
			modelStatus = await cancelKokoroModelDownload();
			await refreshModelStatus();
		} finally {
			modelActionPending = false;
		}
	}

	async function removeModel() {
		if (!window.confirm('Delete the downloaded Kokoro model from this device?')) return;
		modelActionPending = true;
		try {
			modelStatus = await deleteKokoroModel();
			notice = 'The Kokoro model was removed.';
		} finally {
			modelActionPending = false;
		}
	}

	async function refreshLibrary() {
		items = await storage.listDocuments();
	}

	async function refreshCacheStats() {
		cacheStats = await storage.getAudioStats();
	}

	function inferredTitle(content: string): string {
		const firstLine = content
			.split(/\r?\n/u)
			.map((line) => line.replace(/^\s*#{1,6}\s+/u, '').trim())
			.find(Boolean);
		return firstLine?.slice(0, 80) || 'Untitled text';
	}

	async function importPaste(details: PasteDetails) {
		const document = importPlainText({
			content: details.content,
			title: details.title.trim() || inferredTitle(details.content),
			author: details.author.trim() || undefined,
			language: navigator.language,
			source: { kind: 'paste' }
		});
		await storage.saveDocument(document);
		pasteOpen = false;
		await refreshLibrary();
		await openDocument(document.id);
	}

	async function importFile(file: File) {
		error = '';
		notice = '';
		try {
			const extension = file.name.split('.').at(-1)?.toLocaleLowerCase();
			if (extension !== 'txt' && extension !== 'md') {
				throw new Error('Choose a .txt or .md file.');
			}

			const content = await file.text();
			const title = file.name.replace(/\.(?:txt|md)$/iu, '') || inferredTitle(content);
			const document =
				extension === 'md'
					? importMarkdown({
							content,
							title,
							language: navigator.language,
							source: { kind: 'file', format: 'markdown', fileName: file.name }
						})
					: importPlainText({
							content,
							title,
							language: navigator.language,
							source: { kind: 'file', format: 'text', fileName: file.name }
						});

			await storage.saveDocument(document);
			await refreshLibrary();
			await openDocument(document.id);
		} catch (reason) {
			error = reason instanceof Error ? reason.message : 'The file could not be imported.';
		}
	}

	async function openDocument(id: string) {
		error = '';
		const document = await storage.loadDocument(id);
		if (!document) {
			error = 'That document is no longer available.';
			return;
		}

		const savedProgress = await storage.loadProgress(id);
		const firstSection = document.sections.find((section) => section.blocks.length > 0);
		if (!firstSection) {
			error = 'That document has no readable content.';
			return;
		}

		currentDocument = document;
		currentProgress = savedProgress
			? { ...savedProgress, position: clampPosition(document, savedProgress.position) }
			: {
					documentId: document.id,
					position: { sectionId: firstSection.id, blockIndex: 0, textOffset: 0 },
					updatedAt: new Date().toISOString()
				};
		view = 'reader';
	}

	function saveProgress(progress: ReadingProgress) {
		if (!currentDocument) return;
		currentProgress = progress;
		const fraction = progressFraction(currentDocument, progress.position);
		items = items.map((item) =>
			item.id === progress.documentId
				? { ...item, progress: fraction, lastOpenedAt: progress.updatedAt }
				: item
		);
		void storage.saveProgress(progress, fraction).catch((reason: unknown) => {
			error = reason instanceof Error ? reason.message : 'Reading progress could not be saved.';
		});
	}

	async function deleteDocument(item: LibraryItem) {
		if (!window.confirm(`Delete “${item.title}” and its generated audio from this device?`)) return;
		await storage.deleteDocument(item.id);
		await Promise.all([refreshLibrary(), refreshCacheStats()]);
		notice = `“${item.title}” was deleted.`;
	}

	async function clearCurrentAudio() {
		if (!currentDocument) return;
		await storage.clearDocumentAudio(currentDocument.id);
		await refreshCacheStats();
	}

	async function clearAllAudio() {
		await storage.clearAllAudio();
		await refreshCacheStats();
	}

	function returnToLibrary() {
		view = 'library';
		void refreshLibrary();
	}

	function navigate(nextView: 'library' | 'settings') {
		view = nextView;
		notice = '';
		error = '';
		if (nextView === 'settings') void refreshCacheStats();
	}
</script>

<svelte:head>
	<title
		>{view === 'reader' && currentDocument ? `${currentDocument.title} · Voxima` : 'Voxima'}</title
	>
</svelte:head>

{#if view === 'reader' && currentDocument && currentProgress}
	<ReaderView
		document={currentDocument}
		initialProgress={currentProgress}
		cache={storage}
		{provider}
		{profile}
		onback={returnToLibrary}
		onprogress={saveProgress}
		onclearcache={clearCurrentAudio}
		oncachechange={refreshCacheStats}
	/>
{:else}
	<div class="app-shell">
		<AppNav active={view === 'settings' ? 'settings' : 'library'} onnavigate={navigate} />
		<div class="app-content">
			{#if error}
				<div class="app-message error-message" role="alert">
					<span>{error}</span>
					<button type="button" onclick={() => (error = '')}>Dismiss</button>
				</div>
			{:else if notice}
				<div class="app-message notice-message" role="status">
					<span>{notice}</span>
					<button type="button" onclick={() => (notice = '')}>Dismiss</button>
				</div>
			{/if}

			{#if view === 'library'}
				{#if nativeKokoro && modelStatus && modelStatus.phase !== 'ready'}
					<div class="model-notice" role="status">
						<span>
							{modelStatus.phase === 'downloading' || modelStatus.phase === 'verifying'
								? 'Kokoro is being prepared on this device.'
								: 'Download Kokoro before listening with the on-device voice.'}
						</span>
						<button type="button" onclick={() => (view = 'settings')}>Open settings</button>
					</div>
				{/if}
				<LibraryView
					{items}
					{loading}
					onopen={openDocument}
					onpaste={() => (pasteOpen = true)}
					onfile={importFile}
					ondelete={deleteDocument}
				/>
			{:else}
				<SettingsView
					stats={cacheStats}
					{nativeKokoro}
					{modelStatus}
					modelBusy={modelActionPending}
					{lastSynthesis}
					ondownloadmodel={startModelDownload}
					oncancelmodel={cancelModelDownload}
					ondeletemodel={removeModel}
					onclearcache={clearAllAudio}
				/>
			{/if}
		</div>
	</div>
{/if}

{#if pasteOpen}
	<PasteImport onclose={() => (pasteOpen = false)} onimport={importPaste} />
{/if}

<style>
	.app-shell {
		min-height: 100vh;
	}

	.app-content {
		min-height: 100vh;
	}

	.app-message {
		position: relative;
		z-index: 5;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		width: min(calc(100% - var(--space-6)), 44rem);
		margin: var(--space-3) auto 0;
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-sm);
		font-size: 0.88rem;
	}

	.error-message {
		background: var(--color-danger-soft);
		color: var(--color-danger);
	}

	.notice-message {
		background: var(--color-accent-soft);
		color: var(--color-accent-strong);
	}

	.app-message button {
		padding: var(--space-1) var(--space-2);
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		color: currentColor;
		font-weight: 700;
		cursor: pointer;
	}

	.model-notice {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		width: min(calc(100% - var(--space-8)), var(--content-width));
		margin: var(--space-4) auto 0;
		padding: var(--space-3) var(--space-4);
		border: 1px solid color-mix(in srgb, var(--color-highlight) 55%, var(--color-border));
		border-radius: var(--radius-sm);
		background: var(--color-highlight-soft);
	}

	.model-notice button {
		border: 0;
		background: transparent;
		color: var(--color-accent-strong);
		font-weight: 750;
		white-space: nowrap;
		cursor: pointer;
	}

	.app-message button:hover {
		background: rgba(255, 255, 255, 0.45);
	}

	@media (min-width: 52rem) {
		.app-content {
			margin-left: 15rem;
		}

		.app-message {
			margin-top: var(--space-5);
		}
	}
</style>
