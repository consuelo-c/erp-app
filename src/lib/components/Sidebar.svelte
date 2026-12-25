<script lang="ts">
	import type { MenuEntry } from '#lib/navigation.ts';
	import AccordionMenu from './AccordionMenu.svelte';
	import NavFooter from './NavFooter.svelte';

	interface Props {
		menu: MenuEntry[];
		currentHref?: string;
		username: string;
		pathname?: string;
	}

	let { menu, currentHref, username, pathname }: Props = $props();
</script>

<nav class="sidebar" aria-label="Principal">
	<div class="sidebar__brand">
		<img class="sidebar__logo" src="/banquetes-consuelo-c-logo.svg" alt="Banquetes Consuelo C" />
	</div>
	<div class="sidebar__nav"><AccordionMenu {menu} {currentHref} isCompact /></div>
	<NavFooter {username} {pathname} />
</nav>

<style>
	.sidebar {
		position: sticky;
		top: 0;
		box-sizing: border-box;
		display: flex;
		flex: none;
		flex-direction: column;
		width: var(--sidebar-w);
		height: 100dvh;
		background: var(--surface-sidebar);
	}

	.sidebar__brand {
		display: flex;
		flex: none;
		align-items: center;
		padding: var(--space-10) var(--space-9);
		border-bottom: var(--border-w-hair) solid var(--border-sidebar);
	}

	.sidebar__logo {
		display: block;
		width: 100px;
		height: auto;
		filter: brightness(0) invert(1);
	}

	.sidebar__nav {
		flex: 1;
		min-height: 0;
		padding: var(--space-7) var(--space-5);
		overflow-y: auto;
	}
</style>
