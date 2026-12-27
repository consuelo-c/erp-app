<script lang="ts">
	// PROTOTYPE (#1316) variant C: a bottom sheet that rises out of the bar, as tall as its content.
	// Same accordion (Phase 45); the footer (user, Ayuda, Cerrar sesión) is the sheet's header, per the developer.; the sheet grows upward as groups open, up to 85% of the screen.
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade, fly } from 'svelte/transition';
	import type { MenuEntry } from '#lib/navigation.ts';
	import AccordionMenu from './AccordionMenu.svelte';
	import NavFooter from './NavFooter.svelte';

	interface Props {
		open: boolean;
		menu: MenuEntry[];
		currentHref?: string;
		username: string;
		pathname?: string;
		onclose: () => void;
	}

	let { open, menu, currentHref, username, pathname, onclose }: Props = $props();

	const duration = $derived(prefersReducedMotion.current ? 0 : 240);
	// eslint-disable-next-line id-length -- fly's own option
	const slideUp = $derived({ y: '100%', duration, opacity: 1 });
</script>

{#if open}
	<div class="sheet__scrim" aria-hidden="true" onclick={onclose} transition:fade={{ duration }}></div>
	<div class="sheet" role="dialog" aria-modal="true" aria-label="Menú" transition:fly={slideUp}>
		<span class="sheet__grip" aria-hidden="true"></span>
		<div class="sheet__head"><NavFooter {username} {pathname} /></div>
		<div class="sheet__menu"><AccordionMenu {menu} {currentHref} /></div>
	</div>
{/if}

<style>
	.sheet__scrim {
		position: fixed;
		inset: 0;
		z-index: 24;
		background: var(--scrim);
	}

	.sheet {
		position: fixed;
		inset: auto 0 0;
		z-index: 25;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		max-height: 85dvh;
		padding: var(--space-3) 0 96px;
		color: var(--text-on-dark);
		background: var(--surface-sidebar);
		border-radius: var(--radius-dialog) var(--radius-dialog) 0 0;
		box-shadow: var(--shadow-paper);
	}

	.sheet__grip {
		flex: none;
		width: 40px;
		height: 4px;
		margin: 0 auto var(--space-5);
		background: var(--border-sidebar);
		border-radius: 2px;
	}

	/* The footer becomes the sheet's header: its top border moves to the bottom. */
	.sheet__head {
		flex: none;
		border-bottom: var(--border-w-hair) solid var(--border-sidebar);
	}

	.sheet__head :global(.nav-footer) {
		padding-top: 0;
		border-top: 0;
	}

	.sheet__menu {
		padding-top: var(--space-4) !important;
		flex: 1;
		min-height: 0;
		padding: 0 var(--space-5);
		overflow-y: auto;
	}
</style>
