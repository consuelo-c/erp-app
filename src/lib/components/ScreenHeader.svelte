<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	interface Props {
		title?: string;
		backHref?: string;
		actions?: Snippet;
		children?: Snippet;
	}

	let { title, backHref, actions, children }: Props = $props();
</script>

<header class="screen-header">
	{#if backHref}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the caller passes an href built with resolve() -->
		<a class="screen-header__back" href={backHref} aria-label="Volver"><Icon name="back" /></a>
	{/if}
	{#if title}
		<h1 class="screen-header__title">{title}</h1>
	{/if}
	{#if actions}
		<div class="screen-header__actions">{@render actions()}</div>
	{/if}
	{@render children?.()}
</header>

<style>
	.screen-header {
		display: flex;
		flex: none;
		gap: var(--space-6);
		align-items: center;
		padding: var(--screen-header-top)
			max(var(--screen-pad-x), calc((100% - var(--content-max-w)) / 2 + var(--screen-pad-x)))
			var(--space-6);
	}

	.screen-header__back {
		display: grid;
		flex: none;
		place-items: center;
		width: var(--back-btn);
		height: var(--back-btn);
		padding: 0;
		color: var(--text-body);
		cursor: pointer;
		background: var(--surface-subtle);
		border: 0;
		border-radius: var(--radius-round);
	}

	.screen-header__title {
		flex: 1;
		min-width: 0;
		margin: 0;
		font: var(--type-screen-title);
	}

	.screen-header:has(> .screen-header__actions) {
		flex-wrap: wrap;
	}

	.screen-header__title:has(+ .screen-header__actions) {
		flex: 0 1 auto;
	}

	.screen-header__actions {
		display: flex;
		flex: 1 0 auto;
		gap: var(--space-6);
		align-items: center;
		justify-content: flex-end;
	}
</style>
