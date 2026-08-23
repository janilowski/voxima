<script lang="ts">
	import Books from '~icons/ph/books';
	import GearSix from '~icons/ph/gear-six';
	import Waveform from '~icons/ph/waveform';

	type View = 'library' | 'settings';

	let { active, onnavigate }: { active: View; onnavigate: (view: View) => void } = $props();
</script>

<nav class="app-nav" aria-label="Primary navigation">
	<div class="brand" aria-label="Voxima">
		<span class="brand-mark"><Waveform class="icon" /></span>
		<span>Voxima</span>
	</div>

	<div class="nav-items">
		<button
			type="button"
			class:active={active === 'library'}
			aria-current={active === 'library' ? 'page' : undefined}
			onclick={() => onnavigate('library')}
		>
			<Books class="icon" />
			<span>Library</span>
		</button>
		<button
			type="button"
			class:active={active === 'settings'}
			aria-current={active === 'settings' ? 'page' : undefined}
			onclick={() => onnavigate('settings')}
		>
			<GearSix class="icon" />
			<span>Settings</span>
		</button>
	</div>
</nav>

<style>
	.app-nav {
		position: fixed;
		z-index: 20;
		inset: auto 0 0;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 4.5rem;
		padding: var(--space-2) max(var(--space-3), env(safe-area-inset-right))
			max(var(--space-2), env(safe-area-inset-bottom))
			max(var(--space-3), env(safe-area-inset-left));
		border-top: 1px solid var(--color-border);
		background: color-mix(in srgb, var(--color-surface) 94%, transparent);
		backdrop-filter: blur(1rem);
	}

	.brand {
		display: none;
		align-items: center;
		gap: var(--space-3);
		font-size: 1.125rem;
		font-weight: 750;
		letter-spacing: -0.03em;
	}

	.brand-mark {
		display: grid;
		place-items: center;
		width: var(--size-control);
		height: var(--size-control);
		border-radius: var(--radius-sm);
		background: var(--color-accent);
		color: white;
		font-size: 1.35rem;
	}

	.nav-items {
		display: grid;
		grid-template-columns: repeat(2, minmax(6rem, 9rem));
		gap: var(--space-2);
	}

	button {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		min-height: var(--size-control);
		padding: var(--space-2) var(--space-4);
		border: 1px solid transparent;
		border-radius: var(--radius-pill);
		background: transparent;
		color: var(--color-ink-soft);
		font-weight: 650;
		cursor: pointer;
		transition:
			background var(--transition-fast),
			color var(--transition-fast),
			border-color var(--transition-fast);
	}

	button:hover {
		background: var(--color-surface-muted);
		color: var(--color-ink);
	}

	button.active {
		border-color: color-mix(in srgb, var(--color-accent) 35%, transparent);
		background: var(--color-accent-soft);
		color: var(--color-accent-strong);
	}

	@media (min-width: 52rem) {
		.app-nav {
			inset: 0 auto 0 0;
			width: 15rem;
			align-items: stretch;
			justify-content: flex-start;
			flex-direction: column;
			gap: var(--space-7);
			padding: var(--space-6) var(--space-4);
			border-top: 0;
			border-right: 1px solid var(--color-border);
			background: color-mix(in srgb, var(--color-surface) 88%, transparent);
		}

		.brand {
			display: flex;
			padding-inline: var(--space-2);
		}

		.nav-items {
			display: flex;
			flex-direction: column;
			gap: var(--space-2);
		}

		button {
			justify-content: flex-start;
			border-radius: var(--radius-md);
		}
	}
</style>
