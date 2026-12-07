<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import BottomNav from '$lib/components/BottomNav.svelte';
	import BottomSheet from '$lib/components/BottomSheet.svelte';
	import Button from '$lib/components/Button.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import LogoutButton from '$lib/components/LogoutButton.svelte';
	import MenuList from '$lib/components/MenuList.svelte';
	import Sidebar from '$lib/components/Sidebar.svelte';
	import { findCurrentHref, findSheetParent, getMenu, getParentPages } from '$lib/navigation';
	import type { LayoutProps } from './$types';
	// PROTOTYPE for #864, throwaway: ?nav=A|B|C picks the variant; it sticks across navigations.
	import AccordionMenu from './nav-prototype/AccordionMenu.svelte';
	import Drawer from './nav-prototype/Drawer.svelte';
	import PrototypeSwitcher from './nav-prototype/PrototypeSwitcher.svelte';
	import { findVariant } from './nav-prototype/variants';

	let { data, children }: LayoutProps = $props();

	let isMoreOpen = $state(false);
	let variantKey = $state<string | null>(null);
	$effect(() => {
		const key = page.url.searchParams.get('nav');
		if (key) {
			variantKey = key;
		}
	});
	const variant = $derived(findVariant(variantKey));

	// The sheet's rows are links: leaving the page closes it.
	afterNavigate(() => {
		isMoreOpen = false;
	});

	const menu = $derived(getMenu(data.roles));
	// A section outside the login's roles marks nothing, even under a parent the login sees.
	const currentHref = $derived(
		403 === page.status ? undefined : findCurrentHref(menu, page.url.pathname)
	);

	// A slot is current only on its own page, and none while the sheet is open: then, and on every
	// other page, «Más» is.
	const barSlots = $derived(
		variant.bar
			.filter(({ href }) => menu.flatMap(getParentPages).some((page) => page.href === href))
			.map((slot) => ({
				...slot,
				isCurrent: !isMoreOpen && slot.href === currentHref
			}))
	);
	const barItems = $derived([
		...barSlots,
		{
			label: 'Más',
			icon: 'more' as const,
			onclick: openMore,
			isCurrent: !barSlots.some(({ isCurrent }) => isCurrent)
		}
	]);

	let sheetParentLabel = $state<string>();
	let isParentListOpen = $state(false);
	const sheetTitle = $derived((isParentListOpen && sheetParentLabel) || 'Más');

	// The sheet opens on the current parent's list, or on the first list.
	function openMore() {
		isMoreOpen = true;
		return;
		// eslint-disable-next-line no-unreachable -- PROTOTYPE
		const parent = findSheetParent(menu, currentHref);
		sheetParentLabel = parent?.label;
		isParentListOpen = undefined !== parent;
		isMoreOpen = true;
	}
</script>

<!-- Both navigations are in the page; the width decides which one shows. -->
<div class="shell">
	<div class="shell__sidebar">
		<Sidebar {menu} {currentHref} username={data.username ?? ''}>
			{#key variant.key}<AccordionMenu {menu} {currentHref} {variant} theme="dark" />{/key}
		</Sidebar>
	</div>
	<div class="shell__screen">{@render children()}</div>
	<div class="shell__bar"><BottomNav items={barItems} /></div>
</div>

<PrototypeSwitcher current={variant} />

<Drawer bind:open={isMoreOpen} {variant}>
	{#key variant.key}
		<AccordionMenu {menu} {currentHref} {variant} theme={variant.drawerTheme} />
	{/key}
	<div class="prototype-session">
		{#if data.username}<p class="meta">Sesión: <b>{data.username}</b></p>{/if}
		<LogoutButton>
			{#snippet trigger(open)}
				<Button type="button" variant="secondary" size="sm" inline onclick={open}>
					<Icon name="exit" />Cerrar sesión
				</Button>
			{/snippet}
		</LogoutButton>
	</div>
</Drawer>

{#if false}
	<BottomSheet bind:open={isMoreOpen} title={sheetTitle}>
		<MenuList {menu} {currentHref} bind:parentLabel={sheetParentLabel} bind:isParentListOpen>
			{#snippet session()}
				{#if data.username}<p class="meta">Sesión: <b>{data.username}</b></p>{/if}
				<LogoutButton>
					{#snippet trigger(open)}
						<Button type="button" variant="secondary" size="sm" inline onclick={open}>
							<Icon name="exit" />Cerrar sesión
						</Button>
					{/snippet}
				</LogoutButton>
			{/snippet}
		</MenuList>
	</BottomSheet>
{/if}

<style>
	.prototype-session {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: var(--space-6);
		margin-top: auto;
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

		/* A wide child (a chip row, a table) scrolls inside the screen instead of widening it. */
		min-width: 0;
		min-height: 0;
	}

	/* The page scrolls as a whole, so the bottom bar sticks to the viewport's edge to stay in view. */
	.shell__bar {
		position: sticky;
		bottom: 0;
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
