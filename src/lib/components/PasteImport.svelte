<script lang="ts">
	import { onMount } from 'svelte';
	import BookOpenText from '~icons/ph/book-open-text';
	import Plus from '~icons/ph/plus';
	import X from '~icons/ph/x';

	type ImportDetails = {
		title: string;
		author: string;
		content: string;
	};

	let {
		onclose,
		onimport
	}: {
		onclose: () => void;
		onimport: (details: ImportDetails) => Promise<void>;
	} = $props();

	let title = $state('');
	let author = $state('');
	let content = $state('');
	let saving = $state(false);
	let error = $state('');
	let titleInput: HTMLInputElement;

	onMount(() => titleInput.focus());

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!content.trim() || saving) return;

		saving = true;
		error = '';
		try {
			await onimport({ title, author, content });
		} catch (reason) {
			error = reason instanceof Error ? reason.message : 'The text could not be imported.';
			saving = false;
		}
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && !saving) onclose();
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<div class="scrim">
	<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="paste-title">
		<header>
			<div class="heading-mark" aria-hidden="true"><BookOpenText class="icon" /></div>
			<div>
				<h2 id="paste-title">Add pasted text</h2>
				<p>Voxima keeps the normalized reading copy on this device.</p>
			</div>
			<button
				class="icon-button"
				type="button"
				aria-label="Close"
				onclick={onclose}
				disabled={saving}
			>
				<X class="icon" />
			</button>
		</header>

		<form onsubmit={submit}>
			<div class="metadata-grid">
				<label>
					<span>Title <small>optional</small></span>
					<input
						bind:this={titleInput}
						bind:value={title}
						placeholder="Inferred from the first line"
					/>
				</label>
				<label>
					<span>Author <small>optional</small></span>
					<input bind:value={author} autocomplete="off" placeholder="Add if known" />
				</label>
			</div>

			<label class="text-label">
				<span>Text</span>
				<textarea
					bind:value={content}
					rows="12"
					placeholder="Paste an article, essay, chapter, or any text you want to listen to…"
					required></textarea>
			</label>

			{#if error}
				<p class="error" role="alert">{error}</p>
			{/if}

			<footer>
				<button class="secondary" type="button" onclick={onclose} disabled={saving}>Cancel</button>
				<button class="primary" type="submit" disabled={!content.trim() || saving}>
					<Plus class="icon" />
					{saving ? 'Adding…' : 'Add to library'}
				</button>
			</footer>
		</form>
	</div>
</div>

<style>
	.scrim {
		position: fixed;
		z-index: 50;
		inset: 0;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		padding-top: var(--space-7);
		background: rgba(20, 29, 26, 0.46);
		backdrop-filter: blur(0.25rem);
	}

	.sheet {
		width: min(100%, 44rem);
		max-height: calc(100vh - var(--space-7));
		overflow: auto;
		padding: var(--space-5);
		padding-bottom: max(var(--space-5), env(safe-area-inset-bottom));
		border: 0;
		border-radius: var(--radius-lg) var(--radius-lg) 0 0;
		background: var(--color-surface-raised);
		box-shadow: var(--shadow-player);
	}

	header {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: start;
		gap: var(--space-3);
		margin-bottom: var(--space-5);
	}

	.heading-mark,
	.icon-button {
		display: grid;
		place-items: center;
		width: var(--size-control);
		height: var(--size-control);
		border-radius: var(--radius-sm);
	}

	.heading-mark {
		background: var(--color-accent-soft);
		color: var(--color-accent-strong);
		font-size: 1.25rem;
	}

	.icon-button {
		border: 0;
		background: transparent;
		color: var(--color-ink-soft);
		cursor: pointer;
	}

	.icon-button:hover {
		background: var(--color-surface-muted);
		color: var(--color-ink);
	}

	h2,
	p {
		margin: 0;
	}

	h2 {
		font-size: 1.25rem;
		letter-spacing: -0.025em;
	}

	header p {
		margin-top: var(--space-1);
		color: var(--color-ink-soft);
		font-size: 0.875rem;
	}

	form,
	label {
		display: grid;
		gap: var(--space-2);
	}

	form {
		gap: var(--space-4);
	}

	.metadata-grid {
		display: grid;
		gap: var(--space-4);
	}

	label > span {
		font-weight: 700;
	}

	small {
		color: var(--color-ink-faint);
		font-weight: 500;
	}

	input,
	textarea {
		width: 100%;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-sm);
		background: var(--color-surface);
		color: var(--color-ink);
	}

	input {
		min-height: var(--size-control);
		padding: var(--space-2) var(--space-3);
	}

	textarea {
		min-height: 14rem;
		padding: var(--space-3);
		resize: vertical;
		font-family: var(--font-reading);
		font-size: 1.05rem;
		line-height: 1.55;
	}

	input::placeholder,
	textarea::placeholder {
		color: var(--color-ink-faint);
	}

	.error {
		padding: var(--space-3);
		border-radius: var(--radius-sm);
		background: var(--color-danger-soft);
		color: var(--color-danger);
	}

	footer {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-3);
		padding-top: var(--space-2);
	}

	footer button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		min-height: var(--size-control);
		padding: var(--space-2) var(--space-4);
		border-radius: var(--radius-pill);
		font-weight: 700;
		cursor: pointer;
	}

	.secondary {
		border: 1px solid var(--color-border);
		background: var(--color-surface);
	}

	.primary {
		border: 1px solid var(--color-accent);
		background: var(--color-accent);
		color: white;
	}

	button:disabled {
		cursor: not-allowed;
		opacity: 0.52;
	}

	@media (min-width: 42rem) {
		.scrim {
			align-items: center;
			padding: var(--space-5);
		}

		.sheet {
			max-height: calc(100vh - var(--space-7));
			padding: var(--space-6);
			border-radius: var(--radius-lg);
		}

		.metadata-grid {
			grid-template-columns: 1fr 1fr;
		}
	}
</style>
