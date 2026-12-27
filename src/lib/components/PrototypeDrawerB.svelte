<script lang="ts">
	// PROTOTYPE (#1316) variant B: the same right-side drawer, filled from the bottom.
	// No logo; the groups stack up from the footer, so the first group sits nearest the thumb.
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
	// eslint-disable-next-line id-length -- fly's own option
	const slideIn = $derived({ x: '100%', duration, opacity: 1 });
</script>

{#if open}
	<div class="drawer__scrim" aria-hidden="true" onclick={onclose} transition:fade={{ duration }}></div>
	<div class="drawer" role="dialog" aria-modal="true" aria-label="Menú" transition:fly={slideIn}>
		<div class="drawer__menu">
			<div class="drawer__stack"><AccordionMenu {menu} {currentHref} /></div>
		</div>
		<NavFooter {username} {pathname} />
	</div>
{/if}

<style>
	.drawer__scrim {
		position: fixed;
		inset: 0;
		z-index: 24;
		background: var(--scrim);
	}

	.drawer {
		position: fixed;
		inset: 0 0 0 auto;
		z-index: 25;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		width: min(85vw, 340px);
		padding: var(--space-8) 0 96px;
		color: var(--text-on-dark);
		background: var(--surface-sidebar);
	}

	.drawer__menu {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
		padding: 0 var(--space-5);
		overflow-y: auto;
	}

	.drawer__stack {
		margin-top: auto;
		padding-bottom: var(--space-4);
	}
</style>
