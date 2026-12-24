<!-- PROTOTYPE, throwaway (#1230): the navigation variants. Never merge to main. -->
<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade, fly } from 'svelte/transition';
	import BottomNav from '#lib/components/BottomNav.svelte';
	import Drawer from '#lib/components/Drawer.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import { findCurrentHref, getBarSlots, getMenu } from '#lib/navigation.ts';
	import PrototypeBottomNav from '#lib/components/PrototypeBottomNav.svelte';
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import PrototypeTree from '#lib/components/PrototypeTree.svelte';
	import { findProtoCurrent, getProtoBar, getProtoTree } from '#lib/prototype-nav.ts';
	import { proto, protoRoles } from '#lib/prototype-state.svelte.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	let isMoreOpen = $state(false);
	let barHeight = $state(0);
	let moreButton: HTMLElement | undefined;

	afterNavigate(() => {
		isMoreOpen = false;
	});

	const variant = $derived(proto.variant);
	const roles = $derived(protoRoles(data.roles));
	const username = $derived(data.username ?? '');
	const tree = $derived(getProtoTree(roles));
	const currentHref = $derived(
		403 === page.status ? undefined : findProtoCurrent(tree, page.url.pathname)
	);
	const slots = $derived(
		getProtoBar(roles, tree).map((slot) => ({
			...slot,
			isCurrent: slot.href === currentHref
		}))
	);
	const barItems = $derived([
		...slots,
		{
			label: 'Más',
			icon: 'more' as const,
			onclick: openMore,
			isCurrent: !slots.some(({ isCurrent }) => isCurrent)
		}
	]);
	const isToday = $derived('0' === variant);
	const menu = $derived(getMenu(roles));
	const todayHref = $derived(
		403 === page.status ? undefined : findCurrentHref(menu, page.url.pathname)
	);
	const todaySlots = $derived(
		getBarSlots(menu).map((slot) => ({
			...slot,
			isCurrent: !isMoreOpen && slot.href === todayHref
		}))
	);
	const todayItems = $derived([
		...todaySlots,
		isMoreOpen
			? {
					label: 'Cerrar',
					icon: 'close' as const,
					onclick: closeMore,
					isCurrent: true
				}
			: {
					label: 'Más',
					icon: 'more' as const,
					onclick: openMore,
					isCurrent: !todaySlots.some(({ isCurrent }) => isCurrent)
				}
	]);
	const duration = $derived(prefersReducedMotion.current ? 0 : 220);
	// eslint-disable-next-line id-length -- fly's own option
	const slideUp = $derived({ y: '100%', duration, opacity: 1 });
	// eslint-disable-next-line id-length -- fly's own option
	const slideIn = $derived({ x: '100%', duration, opacity: 1 });

	function openMore() {
		isMoreOpen = true;
	}

	function closeMore() {
		isMoreOpen = false;
	}

	function focusFirst(node: HTMLElement) {
		moreButton = document.activeElement as HTMLElement;
		node.querySelector<HTMLElement>('a, button')?.focus();
		return () => moreButton?.focus();
	}

	function closeOnEscape(event: KeyboardEvent) {
		if (isMoreOpen && 'Escape' === event.key) {
			isMoreOpen = false;
		}
	}
</script>

<svelte:window onkeydown={closeOnEscape} />

<a class="skip" href="#main">Saltar al contenido</a>

<div class="shell" style:--proto-bar-h="{barHeight}px">
	<div class="shell__sidebar" inert={isMoreOpen}>
		{#if isToday}
			<Sidebar {menu} currentHref={todayHref} {username} />
		{:else}
			<nav class="sidebar" aria-label="Principal">
				<div class="sidebar__brand">
					<img
						class="sidebar__logo"
						src="/banquetes-consuelo-c-logo.svg"
						alt="Banquetes Consuelo C"
					/>
				</div>
				<PrototypeTree {tree} {currentHref} {username} {variant} />
			</nav>
		{/if}
	</div>
	<div class="shell__screen" id="main" inert={isMoreOpen}>{@render children()}</div>
	<div class="shell__bar" bind:clientHeight={barHeight}>
		{#if isToday}
			<BottomNav items={todayItems} />
		{:else}
			<PrototypeBottomNav items={barItems} {variant} />
		{/if}
	</div>
</div>

{#if isToday}
	<Drawer bind:open={isMoreOpen} {menu} currentHref={todayHref} {username} />
{:else if isMoreOpen}
	<div
		class="more__scrim"
		aria-hidden="true"
		onclick={() => (isMoreOpen = false)}
		transition:fade={{ duration }}
	></div>
	{#if 'C' === variant}
		<div
			class="more more--sheet"
			role="dialog"
			aria-modal="true"
			aria-label="Menú"
			{@attach focusFirst}
			transition:fly={slideUp}
		>
			<div class="more__grip" aria-hidden="true"></div>
			<PrototypeTree {tree} {currentHref} {username} {variant} />
		</div>
	{:else}
		<div
			class="more more--drawer"
			role="dialog"
			aria-modal="true"
			aria-label="Menú"
			{@attach focusFirst}
			transition:fly={slideIn}
		>
			<div class="more__head">
				<img
					class="sidebar__logo"
					src="/banquetes-consuelo-c-logo.svg"
					alt="Banquetes Consuelo C"
				/>
				<button class="more__close" type="button" onclick={() => (isMoreOpen = false)}>
					Cerrar
				</button>
			</div>
			<PrototypeTree {tree} {currentHref} {username} {variant} />
		</div>
	{/if}
{/if}

<PrototypeSwitcher />

<style>
	/* stylelint-disable */
	.skip {
		position: absolute;
		top: -100px;
		left: 8px;
		z-index: 200;
		padding: 8px 12px;
		color: var(--brand-ink);
		background: var(--brand-yellow);
	}

	.skip:focus {
		top: 8px;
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

	.sidebar {
		position: sticky;
		top: 0;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		width: var(--sidebar-w);
		height: 100dvh;
		background: var(--surface-sidebar);
	}

	.sidebar__brand {
		padding: var(--space-9);
		border-bottom: var(--border-w-hair) solid var(--border-sidebar);
	}

	.sidebar__logo {
		display: block;
		width: 90px;
		height: auto;
		filter: brightness(0) invert(1);
	}

	@container (width >= 1024px) {
		.shell {
			grid-template: 'sidebar screen' 1fr / auto 1fr;
		}

		.shell {
			--proto-bar-h: 0px !important;
		}

		.shell__sidebar {
			display: block;
			grid-area: sidebar;
		}

		.shell__bar {
			display: none;
		}
	}

	.more__scrim {
		position: fixed;
		inset: 0;
		z-index: 40;
		background: var(--scrim);
	}

	.more {
		position: fixed;
		z-index: 41;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		color: var(--text-on-dark);
		background: var(--surface-sidebar);
	}

	.more--drawer {
		inset: 0 0 0 auto;
		width: min(85vw, 340px);
	}

	.more__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: var(--space-8) var(--space-8) var(--space-6);
	}

	.more__close {
		min-height: 44px;
		padding: 0 var(--space-6);
		font: var(--weight-semibold) 15px / 1 var(--font-sans);
		color: var(--brand-white);
		background: none;
		border: 1px solid var(--border-sidebar);
		border-radius: var(--radius-md);
	}

	.more--sheet {
		inset: auto 0 0;
		max-height: 85dvh;
		border-radius: 20px 20px 0 0;
		padding-bottom: var(--space-6);
	}

	.more__grip {
		width: 40px;
		height: 4px;
		margin: var(--space-5) auto var(--space-2);
		background: var(--neutral-600);
		border-radius: 2px;
	}
</style>
