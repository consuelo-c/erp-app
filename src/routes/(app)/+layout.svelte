<script lang="ts">
	import { tick } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { MediaQuery } from 'svelte/reactivity';
	import BottomNav from '#lib/components/BottomNav.svelte';
	import Drawer from '#lib/components/Drawer.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import { findCurrentHref, getBarSlots, getMenu } from '#lib/navigation.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	let isMoreOpen = $state(false);

	afterNavigate(() => {
		isMoreOpen = false;
	});

	const isDesktop = new MediaQuery('min-width: 1024px', false);
	const isDrawerOpen = $derived(isMoreOpen && !isDesktop.current);

	const menu = $derived(getMenu(data.roles));
	const currentHref = $derived(
		403 === page.status ? undefined : findCurrentHref(menu, page.url.pathname)
	);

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
					id: 'more-button',
					icon: 'more' as const,
					onclick: openMore,
					isCurrent: !barSlots.some(({ isCurrent }) => isCurrent)
				}
	]);

	function openMore() {
		isMoreOpen = true;
	}

	async function closeMore() {
		isMoreOpen = false;
		await tick();
		document.getElementById('more-button')?.focus();
	}
</script>

<a class="skip" href="#main">Saltar al contenido</a>

<div class="shell">
	<div class="shell__sidebar" inert={isDrawerOpen}>
		<Sidebar {menu} {currentHref} username={data.username ?? ''} pathname={page.url.pathname} />
	</div>
	<div class="shell__screen" inert={isDrawerOpen}>{@render children()}</div>
	<div class="shell__bar"><BottomNav items={barItems} /></div>
</div>

<Drawer
	open={isDrawerOpen}
	{menu}
	{currentHref}
	username={data.username ?? ''}
	pathname={page.url.pathname}
	onclose={closeMore}
/>

<style>
	.skip {
		position: absolute;
		top: -100px;
		left: var(--space-4);
		z-index: 200;
		padding: var(--space-4) var(--space-6);
		font: var(--weight-semibold) var(--text-md) / 1.2 var(--font-sans);
		color: var(--brand-ink);
		background: var(--brand-yellow);
		border-radius: var(--radius-md);
	}

	.skip:focus {
		top: var(--space-4);
	}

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
		min-width: 0;
		min-height: 0;
	}

	.shell__bar {
		position: sticky;
		bottom: 0;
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
