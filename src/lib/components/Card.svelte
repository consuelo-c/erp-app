<script lang="ts">
	import type { Snippet } from 'svelte';
	import Notice from './Notice.svelte';

	interface Props {
		href?: string;
		modified?: boolean;
		head?: Snippet;
		children?: Snippet;
	}

	let { href, modified = false, head, children }: Props = $props();
</script>

<svelte:element
	this={href ? 'a' : 'div'}
	{href}
	class={['card', href && 'card-link', modified && 'card--modified']}
>
	{#if modified}
		<div class="card__notice">
			<Notice tone="warning" strong>⚠ Modificado después de separado</Notice>
		</div>
	{/if}
	{#if head}
		<div class="card__head">{@render head()}</div>
	{/if}
	{@render children?.()}
</svelte:element>

<style>
	.card {
		box-sizing: border-box;
		display: block;
		padding: var(--space-7) var(--space-8);
		margin: 0 0 var(--space-5);
		color: inherit;
		text-decoration: none;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-card);
	}

	a.card {
		padding-right: var(--space-14);
		cursor: pointer;
	}

	.card--modified,
	a.card--modified:hover {
		border: var(--border-w-strong) solid var(--message-warning-fg);
	}

	.card__notice {
		margin-bottom: var(--space-5);
	}

	.card__head {
		display: flex;
		gap: var(--space-5);
		align-items: center;
		justify-content: space-between;
		margin-bottom: var(--space-2);
	}
</style>
