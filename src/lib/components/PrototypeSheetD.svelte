<script lang="ts">
	// PROTOTYPE (#1316) variant D: a bottom sheet with the groups as a grid of tiles next to the bar,
	// and the chosen group's pages listed above them. One group shows at a time: the current page's,
	// else the last one chosen. This replaces Phase 45's accordion (groups that stay open).
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade, fly } from 'svelte/transition';
	import { findCurrentParent, startsSubheading, type MenuEntry } from '#lib/navigation.ts';
	import Icon from './Icon.svelte';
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

	let chosen = $state<string | undefined>(
		typeof localStorage === 'undefined' ? undefined : (localStorage.getItem('proto-1316-group') ?? undefined)
	);
	const shownLabel = $derived(
		chosen ?? findCurrentParent(menu, currentHref)?.label ?? menu[0]?.label
	);
	const shown = $derived(menu.find(({ label }) => label === shownLabel) ?? menu[0]);

	function choose(label: string) {
		chosen = label;
		localStorage.setItem('proto-1316-group', label);
	}
</script>

{#if open}
	<div class="sheet__scrim" aria-hidden="true" onclick={onclose} transition:fade={{ duration }}></div>
	<div class="sheet" role="dialog" aria-modal="true" aria-label="Menú" transition:fly={slideUp}>
		<span class="sheet__grip" aria-hidden="true"></span>
		<div class="sheet__pages">
			<p class="sheet__title">{shown.label}</p>
			{#each shown.children as page, index (page.href)}
				{#if startsSubheading(page, shown.children[index - 1])}
					<p class="sheet__subheading">{page.subheading}</p>
				{/if}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- MENU builds its hrefs with resolve() -->
				<a class="sheet__page" href={page.href} aria-current={page.href === currentHref ? 'page' : undefined}>
					{page.label}
				</a>
			{/each}
		</div>
		<div class="sheet__groups" role="tablist" aria-label="Grupos">
			{#each menu as group (group.label)}
				<button
					class="sheet__group"
					type="button"
					role="tab"
					aria-selected={group.label === shown.label}
					onclick={() => choose(group.label)}
				>
					<Icon name={group.icon} /><span>{group.label}</span>
				</button>
			{/each}
		</div>
		<NavFooter {username} {pathname} />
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
		margin: 0 auto var(--space-4);
		background: var(--border-sidebar);
		border-radius: 2px;
	}

	.sheet__pages {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: var(--space-1);
		min-height: 0;
		padding: 0 var(--space-5) var(--space-4);
		overflow-y: auto;
	}

	.sheet__title {
		padding: 0 var(--space-6) var(--space-3);
		margin: 0;
		font: var(--weight-semibold) var(--text-label) / 1.2 var(--font-sans);
		color: var(--neutral-400);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	.sheet__subheading {
		padding: var(--space-4) var(--space-6) var(--space-1);
		margin: 0;
		font: var(--weight-semibold) var(--text-label) / 1.2 var(--font-sans);
		color: var(--neutral-400);
	}

	.sheet__page {
		display: flex;
		align-items: center;
		min-height: 48px;
		padding: 0 var(--space-6);
		font: var(--weight-regular) var(--text-md) / 1.2 var(--font-sans);
		color: var(--text-on-dark);
		text-decoration: none;
		border-radius: var(--radius-md);
	}

	.sheet__page[aria-current='page'] {
		font-weight: var(--weight-semibold);
		color: var(--sand-hover);
		background: var(--sand-tint);
	}

	.sheet__groups {
		display: grid;
		flex: none;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--space-2);
		padding: var(--space-4) var(--space-5);
		border-top: var(--border-w-hair) solid var(--border-sidebar);
	}

	.sheet__group {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		align-items: center;
		justify-content: center;
		min-height: 60px;
		font: var(--type-nav);
		color: var(--text-on-dark);
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-net);
	}

	.sheet__group[aria-selected='true'] {
		font-weight: var(--weight-semibold);
		color: var(--sand-hover);
		background: var(--sand-tint);
	}
</style>
