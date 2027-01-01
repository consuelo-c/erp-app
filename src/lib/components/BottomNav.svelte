<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import Icon from './Icon.svelte';

	type Item = {
		label: string;
		icon: ComponentProps<typeof Icon>['name'];
		href?: string;
		onclick?: () => void;
		isCurrent?: boolean;
		isFallback?: boolean;
	};

	let { items }: { items: Item[] } = $props();

	const hasCurrent = $derived(items.some((item) => item.isCurrent));
	const buttons: Record<string, HTMLButtonElement | undefined> = $state({});

	function isCurrentItem(item: Item): boolean {
		return !!item.isCurrent || (!!item.isFallback && !hasCurrent);
	}

	export function focusItem(label: string) {
		buttons[label]?.focus();
	}
</script>

<nav class="bottom-nav" aria-label="Principal">
	{#each items as item (item.label)}
		{@const current = isCurrentItem(item) ? 'page' : undefined}
		{#if item.href}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the caller passes an href built with resolve() -->
			<a class="bottom-nav__item" href={item.href} aria-current={current}>
				<Icon name={item.icon} /><span>{item.label}</span>
			</a>
		{:else}
			<button
				bind:this={buttons[item.label]}
				class="bottom-nav__item"
				type="button"
				onclick={item.onclick}
				aria-current={current}
			>
				<Icon name={item.icon} /><span>{item.label}</span>
			</button>
		{/if}
	{/each}
</nav>

<style>
	.bottom-nav {
		display: flex;
		flex: none;
		padding: var(--space-3) var(--space-2) var(--space-11);
		background: var(--surface-sidebar);
		border-top: var(--border-w-hair) solid var(--border-sidebar);
	}

	.bottom-nav__item {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: var(--space-1);
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: var(--bar-item-min);
		padding: var(--space-2) 0;
		margin: 0 var(--space-1);
		font: var(--type-nav);
		color: var(--text-on-dark);
		white-space: nowrap;
		text-decoration: none;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-net);
	}

	.bottom-nav__item:hover {
		color: var(--text-on-dark-strong);
	}

	.bottom-nav__item[aria-current='page'] {
		font-weight: var(--weight-semibold);
		color: var(--nav-active-fg);
		background: var(--nav-active-bg);
	}
</style>
