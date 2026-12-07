<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { MediaQuery } from 'svelte/reactivity';
	import BottomNav from '$lib/components/BottomNav.svelte';
	import Drawer from '$lib/components/Drawer.svelte';
	import Sidebar from '$lib/components/Sidebar.svelte';
	import { findCurrentHref, getBarSlots, getMenu } from '$lib/navigation';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	let isMoreOpen = $state(false);

	// The menu's items are links: leaving the page closes the drawer.
	afterNavigate(() => {
		isMoreOpen = false;
	});

	// The drawer is the phone's: on a desktop width, where the bar hides, it never holds the page inert.
	const isDesktop = new MediaQuery('min-width: 1024px', false);
	const isDrawerOpen = $derived(isMoreOpen && !isDesktop.current);

	const menu = $derived(getMenu(data.roles));
	// A section outside the login's roles marks nothing, even under a parent the login sees.
	const currentHref = $derived(
		403 === page.status ? undefined : findCurrentHref(menu, page.url.pathname)
	);

	// A slot is current only on its own page, and none while the drawer is open: then «Cerrar» is,
	// and on every other page «Más» is.
	const barSlots = $derived(
		getBarSlots(menu).map((slot) => ({
			...slot,
			isCurrent: !isDrawerOpen && slot.href === currentHref
		}))
	);
	const barItems = $derived([
		...barSlots,
		isDrawerOpen
			? { label: 'Cerrar', icon: 'close' as const, onclick: closeMore, isCurrent: true }
			: {
					label: 'Más',
					icon: 'more' as const,
					onclick: openMore,
					isCurrent: !barSlots.some(({ isCurrent }) => isCurrent)
				}
	]);

	function openMore() {
		isMoreOpen = true;
	}

	function closeMore() {
		isMoreOpen = false;
	}
</script>

<!-- Both navigations are in the page; the width decides which one shows. -->
<div class="shell">
	<div class="shell__sidebar" inert={isDrawerOpen}>
		<Sidebar {menu} {currentHref} username={data.username ?? ''} />
	</div>
	<div class="shell__screen" inert={isDrawerOpen}>{@render children()}</div>
	<div class="shell__bar"><BottomNav items={barItems} /></div>
</div>

<Drawer
	bind:open={() => isDrawerOpen, (open) => (isMoreOpen = open)}
	{menu}
	{currentHref}
	username={data.username ?? ''}
/>

<style>
	.shell {
		display: grid;
		grid-template:
			'screen' 1fr
			'bar' auto
			/ 1fr;
		min-height: 100dvh;
	}

	.shell__screen {
		grid-area: screen;

		/* A wide child (a chip row, a table) scrolls inside the screen instead of widening it. */
		min-width: 0;
		min-height: 0;
	}

	/* The page scrolls as a whole, so the bottom bar sticks to the viewport's edge to stay in view. */
	.shell__bar {
		position: sticky;
		bottom: 0;

		/* Above the phone drawer, so «Cerrar» stays in reach. */
		z-index: 30;
		grid-area: bar;
	}

	.shell__sidebar {
		display: none;
	}

	@container (width >= 1024px) {
		.shell {
			grid-template: 'sidebar screen' 1fr / auto 1fr;
		}

		.shell__sidebar {
			display: block;
			grid-area: sidebar;
			min-height: 0;
		}

		.shell__bar {
			display: none;
		}
	}
</style>
