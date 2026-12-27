<script lang="ts">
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

	const duration = $derived(prefersReducedMotion.current ? 0 : 220);
	// eslint-disable-next-line id-length -- `y` is fly's own option
	const slideUp = $derived({ y: '100%', duration, opacity: 1 });

	function closeOnEscape(event: KeyboardEvent) {
		const isInDialog = event.target instanceof Element && null !== event.target.closest('dialog');
		if (open && 'Escape' === event.key && !isInDialog) {
			onclose();
		}
	}

	function focusFirst(node: HTMLElement) {
		node.querySelector<HTMLElement>('.drawer__menu a, .drawer__menu button')?.focus();
	}
</script>

<svelte:window onkeydown={closeOnEscape} />

{#if open}
	<div
		class="drawer__scrim"
		aria-hidden="true"
		onclick={onclose}
		transition:fade={{ duration }}
	></div>
	<div
		class="drawer"
		role="dialog"
		aria-modal="true"
		aria-label="Menú"
		{@attach focusFirst}
		transition:fly={slideUp}
	>
		<span class="drawer__grip" aria-hidden="true"></span>
		<div class="drawer__head"><NavFooter {username} {pathname} /></div>
		<div class="drawer__menu"><AccordionMenu {menu} {currentHref} /></div>
	</div>
{/if}

<style>
	.drawer__scrim {
		position: fixed;
		inset: 0;
		z-index: 24;
		background: var(--scrim);
	}

	/* A bottom sheet that rises out of the bar; the bar (z-index 30) stays above it. */
	.drawer {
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

	.drawer__grip {
		flex: none;
		width: 40px;
		height: 4px;
		margin: 0 auto var(--space-5);
		background: var(--border-sidebar);
		border-radius: 2px;
	}

	/* The footer is the sheet's header: its top border becomes the hairline below it. */
	.drawer__head {
		flex: none;
		border-bottom: var(--border-w-hair) solid var(--border-sidebar);
	}

	.drawer__head :global(.nav-footer) {
		padding-top: 0;
		border-top: 0;
	}

	.drawer__menu {
		flex: 1;
		min-height: 0;
		padding: var(--space-4) var(--space-5) 0;
		overflow-y: auto;
	}
</style>
