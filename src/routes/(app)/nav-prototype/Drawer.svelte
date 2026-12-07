<script lang="ts">
	// PROTOTYPE for #864, throwaway: the phone menu, a dialog sliding in from a side.
	// Closes on the scrim, the ×, Esc, and any navigation (the layout's afterNavigate).
	import type { Snippet } from 'svelte';
	import IconButton from '$lib/components/IconButton.svelte';
	import type { NavVariant } from './variants';

	interface Props {
		open: boolean;
		variant: NavVariant;
		children: Snippet;
	}

	let { open = $bindable(), variant, children }: Props = $props();

	// Closed from the bar, the drawer is non-modal so the bar stays above it and tappable.
	function syncOpen(dialog: HTMLDialogElement) {
		if (!open) {
			dialog.close();
			return;
		}
		if (dialog.open) {
			return;
		}
		if (variant.isClosedFromBar) {
			dialog.show();
		} else {
			dialog.showModal();
		}
	}

	function closeOnScrim(event: MouseEvent) {
		if (event.target === event.currentTarget) {
			open = false;
		}
	}
	function closeOnEscape(event: KeyboardEvent) {
		if (open && variant.isClosedFromBar && 'Escape' === event.key) {
			open = false;
		}
	}
</script>

<svelte:window onkeydown={closeOnEscape} />

{#if open && variant.isClosedFromBar}
	<div class="drawer__scrim" aria-hidden="true" onclick={() => (open = false)}></div>
{/if}

<dialog
	class={[
		'drawer',
		`drawer--${variant.drawerSide}`,
		`drawer--${variant.drawerTheme}`,
		variant.isFullScreen && 'drawer--full',
		variant.isClosedFromBar && 'drawer--above-bar'
	]}
	aria-label="Menú"
	{@attach syncOpen}
	onclose={() => (open = false)}
	onclick={closeOnScrim}
>
	<div class="drawer__head">
		<img class="drawer__logo" src="/banquetes-consuelo-c-logo.svg" alt="Banquetes Consuelo C" />
		{#if !variant.isClosedFromBar}
			<IconButton icon="close" label="Cerrar" onclick={() => (open = false)} />
		{/if}
	</div>
	<div class="drawer__body">{@render children()}</div>
</dialog>

<style>
	.drawer {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		width: min(85vw, 340px);
		max-width: none;
		height: 100dvh;
		max-height: none;
		padding: var(--space-8) var(--space-5) var(--space-11);
		margin: 0;
		overflow-y: auto;
		border: 0;
	}

	/* Under the bar: the bar (z 30) stays on top, its «Más» now the ×. */
	.drawer--above-bar {
		position: fixed;
		inset: 0 0 0 auto;
		z-index: 25;
		padding-bottom: 96px;
	}

	.drawer__scrim {
		position: fixed;
		inset: 0;
		z-index: 24;
		background: var(--scrim);
	}

	.drawer:not([open]) {
		display: none;
	}

	.drawer--left {
		margin-right: auto;
		animation: slide-left 0.22s ease;
	}

	.drawer--right {
		margin-left: auto;
		animation: slide-right 0.22s ease;
	}

	.drawer--full {
		width: 100vw;
	}

	.drawer--dark {
		color: var(--text-on-dark);
		background: var(--surface-sidebar);
	}

	.drawer--light {
		color: var(--text-body);
		background: var(--surface-card);
	}

	.drawer::backdrop {
		background: var(--scrim);
	}

	.drawer__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 var(--space-4) var(--space-6);
	}

	.drawer__logo {
		width: 90px;
	}

	.drawer--dark .drawer__logo {
		filter: brightness(0) invert(1);
	}

	.drawer--dark :global(.icon-button) {
		color: var(--text-on-dark);
	}

	.drawer__body {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: var(--space-6);
	}

	@keyframes slide-left {
		from {
			transform: translateX(-100%);
		}
	}

	@keyframes slide-right {
		from {
			transform: translateX(100%);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.drawer {
			animation: none;
		}
	}
</style>
