<!-- PROTOTYPE, throwaway (#1230). Never merge to main. -->
<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import Icon from './Icon.svelte';

	type Item = {
		label: string;
		icon: ComponentProps<typeof Icon>['name'];
		href?: string;
		onclick?: () => void;
		isCurrent?: boolean;
	};

	let { items, variant }: { items: Item[]; variant: string } = $props();
</script>

<nav class="bar bar--{variant}" aria-label="Principal">
	{#each items as item (item.label)}
		{@const current = item.isCurrent ? 'page' : undefined}
		{#if item.href}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built with resolve() -->
			<a class="bar__item" href={item.href} aria-current={current}>
				<span class="bar__pill"><Icon name={item.icon} /></span>
				<span class="bar__label">{item.label}</span>
			</a>
		{:else}
			<button
				class="bar__item"
				type="button"
				onclick={item.onclick}
				aria-current={current}
				aria-haspopup="dialog"
			>
				<span class="bar__pill"><Icon name={item.icon} /></span>
				<span class="bar__label">{item.label}</span>
			</button>
		{/if}
	{/each}
</nav>

<style>
	/* stylelint-disable */
	.bar {
		display: flex;
		flex: none;
		padding: var(--space-3) var(--space-2) var(--space-10);
		background: var(--surface-card);
		border-top: var(--border-w-hair) solid var(--border-default);
	}

	.bar__item {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 52px;
		padding: 0;
		font: var(--weight-regular) 12px / 1.2 var(--font-sans);
		color: var(--text-secondary);
		white-space: nowrap;
		text-decoration: none;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.bar__pill {
		display: grid;
		place-items: center;
		width: 56px;
		height: 30px;
		border-radius: 999px;
	}

	.bar__item[aria-current='page'] {
		font-weight: var(--weight-semibold);
		color: var(--sand-hover);
	}

	.bar__item[aria-current='page'] .bar__pill {
		background: var(--sand-tint);
	}

	/* B: the pill wraps icon and label */
	.bar--B .bar__item {
		margin: 0 2px;
		padding: var(--space-2) 0;
		border-radius: 14px;
	}

	.bar--B .bar__pill {
		height: 26px;
	}

	.bar--B .bar__item[aria-current='page'] {
		background: var(--sand-tint);
	}

	.bar--B .bar__item[aria-current='page'] .bar__pill {
		background: none;
	}

	/* C: icon pill, labels in body color, the current one in sand */
	.bar--C .bar__item {
		color: var(--text-body);
	}

	.bar--C .bar__pill {
		width: 64px;
		height: 32px;
	}

	.bar--C .bar__item[aria-current='page'] .bar__pill {
		box-shadow: inset 0 0 0 1px var(--sand);
	}
</style>
