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
	// eslint-disable-next-line id-length -- `x` is fly's own option
	const slideIn = $derived({ x: '100%', duration, opacity: 1 });

	function closeOnEscape(event: KeyboardEvent) {
		const isInDialog = event.target instanceof Element && null !== event.target.closest('dialog');
		if (open && 'Escape' === event.key && !isInDialog) {
			onclose();
		}
	}

	function focusFirst(node: HTMLElement) {
		node.querySelector<HTMLElement>('a, button')?.focus();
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
		transition:fly={slideIn}
	>
		<div class="drawer__head">
			<img class="drawer__logo" src="/banquetes-consuelo-c-logo.svg" alt="Banquetes Consuelo C" />
		</div>
		<div class="drawer__menu"><AccordionMenu {menu} {currentHref} /></div>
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

	.drawer__head {
		padding: 0 var(--space-9) var(--space-6);
	}

	.drawer__logo {
		display: block;
		width: 90px;
		height: auto;
		filter: brightness(0) invert(1);
	}

	.drawer__menu {
		flex: 1;
		min-height: 0;
		padding: 0 var(--space-5);
		overflow-y: auto;
	}
</style>
