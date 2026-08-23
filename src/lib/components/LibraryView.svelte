<script lang="ts">
	import type { LibraryItem } from '$lib/storage/library';
	import BookOpenText from '~icons/ph/book-open-text';
	import Books from '~icons/ph/books';
	import FileText from '~icons/ph/file-text';
	import Plus from '~icons/ph/plus';
	import Trash from '~icons/ph/trash';
	import UploadSimple from '~icons/ph/upload-simple';

	let {
		items,
		loading,
		onopen,
		onpaste,
		onfile,
		ondelete
	}: {
		items: LibraryItem[];
		loading: boolean;
		onopen: (id: string) => void;
		onpaste: () => void;
		onfile: (file: File) => void;
		ondelete: (item: LibraryItem) => void;
	} = $props();

	let fileInput: HTMLInputElement;
	const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

	function handleFile(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (file) onfile(file);
		input.value = '';
	}
</script>

<div class="library-view">
	<header class="page-header">
		<div>
			<h1>Your library</h1>
			<p>Long reads, ready where you left them.</p>
		</div>

		<div class="header-actions">
			<input
				bind:this={fileInput}
				class="sr-only"
				type="file"
				accept=".txt,.md,text/plain,text/markdown"
				onchange={handleFile}
			/>
			<button class="secondary-action" type="button" onclick={() => fileInput.click()}>
				<UploadSimple class="icon" />
				Import file
			</button>
			<button class="primary-action" type="button" onclick={onpaste}>
				<Plus class="icon" />
				Paste text
			</button>
		</div>
	</header>

	{#if loading}
		<div class="status-card" role="status">
			<span class="loader" aria-hidden="true"></span>
			Loading your local library…
		</div>
	{:else if items.length === 0}
		<section class="empty-state">
			<div class="empty-illustration" aria-hidden="true">
				<Books class="books-icon" />
				<FileText class="file-icon" />
			</div>
			<h2>Bring something worth listening to</h2>
			<p>
				Paste a long article or import a Markdown or plain-text file. Your document and place stay
				in this browser or app.
			</p>
			<div class="empty-actions">
				<button class="primary-action" type="button" onclick={onpaste}>
					<BookOpenText class="icon" />
					Paste your first text
				</button>
				<button class="text-action" type="button" onclick={() => fileInput.click()}>
					<UploadSimple class="icon" />
					Choose .txt or .md
				</button>
			</div>
		</section>
	{:else}
		<section class="library-grid" aria-label="Documents">
			{#each items as item (item.id)}
				<article class="book-card">
					<button class="book-open" type="button" onclick={() => onopen(item.id)}>
						<span class="cover" aria-hidden="true">
							<span>{item.title.slice(0, 1).toLocaleUpperCase()}</span>
							<BookOpenText class="icon" />
						</span>
						<span class="book-details">
							<span class="book-title">{item.title}</span>
							<span class="book-author">{item.author || item.sourceLabel}</span>
							<span
								class="progress-track"
								aria-label={`${Math.round(item.progress * 100)}% complete`}
							>
								<span style:width={`${Math.max(item.progress * 100, 2)}%`}></span>
							</span>
							<span class="book-meta">
								{Math.round(item.progress * 100)}% · Opened {dateFormatter.format(
									new Date(item.lastOpenedAt)
								)}
							</span>
						</span>
					</button>
					<button
						class="delete-button"
						type="button"
						aria-label={`Delete ${item.title}`}
						onclick={() => ondelete(item)}
					>
						<Trash class="icon" />
					</button>
				</article>
			{/each}
		</section>
	{/if}
</div>

<style>
	.library-view {
		width: min(100%, var(--content-width));
		margin-inline: auto;
		padding: var(--space-5) var(--space-4) calc(var(--space-8) + var(--space-7));
	}

	.page-header {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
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

	.page-header p {
		margin-top: var(--space-2);
		color: var(--color-ink-soft);
		font-size: 1.05rem;
	}

	.header-actions,
	.empty-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
	}

	.primary-action,
	.secondary-action,
	.text-action {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		min-height: var(--size-control);
		padding: var(--space-2) var(--space-4);
		border-radius: var(--radius-pill);
		font-weight: 700;
		cursor: pointer;
		transition:
			transform var(--transition-fast),
			background var(--transition-fast);
	}

	.primary-action {
		border: 1px solid var(--color-accent);
		background: var(--color-accent);
		color: white;
	}

	.primary-action:hover {
		background: var(--color-accent-strong);
		transform: translateY(-1px);
	}

	.secondary-action {
		border: 1px solid var(--color-border);
		background: var(--color-surface);
	}

	.secondary-action:hover,
	.text-action:hover {
		background: var(--color-surface-muted);
	}

	.text-action {
		border: 1px solid transparent;
		background: transparent;
		color: var(--color-accent-strong);
	}

	.status-card,
	.empty-state {
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		background: color-mix(in srgb, var(--color-surface) 92%, transparent);
		box-shadow: var(--shadow-soft);
	}

	.status-card {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-5);
		color: var(--color-ink-soft);
	}

	.loader {
		width: 1.25rem;
		height: 1.25rem;
		border: 0.1875rem solid var(--color-accent-soft);
		border-top-color: var(--color-accent);
		border-radius: 50%;
		animation: spin 800ms linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(1turn);
		}
	}

	.empty-state {
		display: grid;
		justify-items: center;
		padding: var(--space-7) var(--space-5);
		text-align: center;
	}

	.empty-illustration {
		position: relative;
		width: 8rem;
		height: 7rem;
		margin-bottom: var(--space-4);
		color: var(--color-accent-strong);
	}

	:global(.books-icon) {
		position: absolute;
		inset: 0 auto auto 0;
		width: 6.5rem;
		height: 6.5rem;
	}

	:global(.file-icon) {
		position: absolute;
		right: 0;
		bottom: 0;
		width: 3.25rem;
		height: 3.25rem;
		padding: var(--space-2);
		border: 0.25rem solid var(--color-surface);
		border-radius: var(--radius-md);
		background: var(--color-highlight);
		color: var(--color-ink);
	}

	.empty-state h2 {
		font-size: clamp(1.5rem, 5vw, 2rem);
		letter-spacing: -0.035em;
	}

	.empty-state > p {
		max-width: 34rem;
		margin: var(--space-3) 0 var(--space-5);
		color: var(--color-ink-soft);
	}

	.library-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 18rem), 1fr));
		gap: var(--space-4);
	}

	.book-card {
		position: relative;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		background: var(--color-surface);
		box-shadow: 0 0.25rem 1rem rgba(27, 39, 35, 0.04);
		transition:
			transform var(--transition-medium),
			box-shadow var(--transition-medium),
			border-color var(--transition-medium);
	}

	.book-card:hover {
		transform: translateY(-0.125rem);
		border-color: color-mix(in srgb, var(--color-accent) 30%, var(--color-border));
		box-shadow: var(--shadow-soft);
	}

	.book-open {
		display: grid;
		grid-template-columns: 4.75rem 1fr;
		gap: var(--space-4);
		width: 100%;
		padding: var(--space-4);
		padding-right: var(--space-7);
		border: 0;
		border-radius: inherit;
		background: transparent;
		text-align: left;
		cursor: pointer;
	}

	.cover {
		display: flex;
		min-height: 6.5rem;
		flex-direction: column;
		justify-content: space-between;
		padding: var(--space-3);
		border-radius: var(--radius-sm);
		background: linear-gradient(145deg, var(--color-accent-strong), var(--color-accent));
		color: white;
		box-shadow: 0 0.5rem 1rem rgba(8, 86, 72, 0.16);
	}

	.cover span {
		font-family: var(--font-reading);
		font-size: 2rem;
		font-weight: 700;
		line-height: 1;
	}

	.cover :global(.icon) {
		align-self: flex-end;
		opacity: 0.82;
	}

	.book-details {
		display: flex;
		min-width: 0;
		flex-direction: column;
	}

	.book-title {
		display: -webkit-box;
		overflow: hidden;
		font-family: var(--font-reading);
		font-size: 1.2rem;
		font-weight: 680;
		line-height: 1.2;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	.book-author,
	.book-meta {
		color: var(--color-ink-soft);
		font-size: 0.8rem;
	}

	.book-author {
		margin-top: var(--space-1);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.progress-track {
		display: block;
		height: 0.35rem;
		margin-top: auto;
		overflow: hidden;
		border-radius: var(--radius-pill);
		background: var(--color-surface-muted);
	}

	.progress-track span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--color-accent);
	}

	.book-meta {
		margin-top: var(--space-2);
	}

	.delete-button {
		position: absolute;
		top: var(--space-2);
		right: var(--space-2);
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

	.delete-button:hover {
		background: var(--color-danger-soft);
		color: var(--color-danger);
	}

	@media (min-width: 42rem) {
		.library-view {
			padding: var(--space-7) var(--space-6) var(--space-8);
		}

		.page-header {
			align-items: flex-end;
			justify-content: space-between;
			flex-direction: row;
		}
	}
</style>
