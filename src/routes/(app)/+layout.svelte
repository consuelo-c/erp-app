<script lang="ts">
	import { setContext, tick } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { MediaQuery } from 'svelte/reactivity';
	import BottomNav from '#lib/components/BottomNav.svelte';
	import Drawer from '#lib/components/Drawer.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import { BOTTOM_BAR_TOP } from '#lib/bottom-bar.ts';
	import { findCurrentHref, getBarSlots, getMenu } from '#lib/navigation.ts';
	import type { LayoutProps } from './$types';
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import { SEARCH_FORM_VARIANTS, searchFormPrototype } from '#lib/prototype-search-form.svelte.ts';

	let { data, children }: LayoutProps = $props();

	const MORE_LABEL = 'Más';

	let isMoreOpen = $state(false);
	let bottomNav = $state<ReturnType<typeof BottomNav>>();
	let bottomBar = $state<HTMLElement>();

	setContext(BOTTOM_BAR_TOP, () => {
		const bar = bottomBar?.getBoundingClientRect();
		return bar && 0 < bar.height ? bar.top : undefined;
	});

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
					label: MORE_LABEL,
					icon: 'more' as const,
					onclick: openMore,
					isFallback: true
				}
	]);

	function openMore() {
		isMoreOpen = true;
	}

	async function closeMore() {
		isMoreOpen = false;
		await tick();
		bottomNav?.focusItem(MORE_LABEL);
	}
	searchFormPrototype.variant = page.url.searchParams.get('variant') ?? 'A';
</script>

<PrototypeSwitcher
	variants={SEARCH_FORM_VARIANTS}
	current={searchFormPrototype.variant}
	onchange={(key) => (searchFormPrototype.variant = key)}
/>

<a class="skip" href="#main">Saltar al contenido</a>

<div class="shell">
	<div class="shell__sidebar" inert={isDrawerOpen}>
		<Sidebar {menu} {currentHref} username={data.username ?? ''} pathname={page.url.pathname} />
	</div>
	<div class="shell__screen" inert={isDrawerOpen}>{@render children()}</div>
	<div class="shell__bar" bind:this={bottomBar}>
		<BottomNav bind:this={bottomNav} items={barItems} />
	</div>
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
		top: 0;
		left: var(--space-4);
		z-index: 200;
		padding: var(--space-4) var(--space-6);
		font: var(--weight-semibold) var(--text-md) / 1.2 var(--font-sans);
		color: var(--brand-ink);
		background: var(--brand-yellow);
		border-radius: var(--radius-md);
		transform: translateY(-100%);
	}

	.skip:focus {
		transform: translateY(var(--space-4));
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
