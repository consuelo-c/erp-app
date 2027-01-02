<script lang="ts">
	import type { Snippet } from 'svelte';
	import Card from './Card.svelte';
	import Icon from './Icon.svelte';

	interface Props {
		href?: string;
		onopen?: () => void;
		badges?: Snippet;
		children: Snippet;
		secondary?: Snippet;
		action?: Snippet;
		amount?: Snippet;
		details?: Snippet;
	}

	let { href, onopen, badges, children, secondary, action, amount, details }: Props = $props();

	let isOpen = $state(false);
</script>

<div class="listing-card">
	<Card head={badges ? head : undefined}>
		<div class="listing-card__body">
			<div class="listing-card__main">
				{#if href}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the page resolves it -->
					<a class="row-link" {href}>{@render children()}</a>
				{:else if onopen}
					<button type="button" class="row-link" onclick={onopen}>{@render children()}</button>
				{:else}
					<span class="main-line">{@render children()}</span>
				{/if}
				{#if secondary}<div class="listing-card__secondary">{@render secondary()}</div>{/if}
			</div>
			{#if action}
				<div class="listing-card__action">{@render action()}</div>
			{:else if amount}
				<div class="listing-card__amount">{@render amount()}</div>
			{/if}
		</div>
		{#if details}
			<button
				type="button"
				class="listing-card__info"
				aria-expanded={isOpen}
				aria-label="Más información"
				onclick={() => (isOpen = !isOpen)}
			>
				<Icon name="info" />
			</button>
			{#if isOpen}<div class="listing-card__details">{@render details()}</div>{/if}
		{/if}
	</Card>
</div>

{#snippet head()}
	<span class="listing-card__badges">{@render badges?.()}</span>
{/snippet}

<style>
	.listing-card {
		position: relative;
		display: block;
		font-size: var(--text-row);
	}

	.listing-card__badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}

	.listing-card__body {
		display: flex;
		gap: var(--space-6);
		align-items: center;
		justify-content: space-between;
	}

	.listing-card__main {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	button.row-link {
		padding: 0;
		font: inherit;
		font-weight: var(--weight-bold);
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.row-link,
	.main-line {
		font-weight: var(--weight-bold);
		color: inherit;
		overflow-wrap: anywhere;
		text-decoration: none;
	}

	.row-link::after {
		position: absolute;
		inset: 0;
		content: '';
	}

	.listing-card__secondary {
		font-size: var(--text-row-secondary);
		color: var(--text-secondary);
	}

	.listing-card__action,
	.listing-card__amount {
		flex: none;
	}

	.listing-card__action {
		position: relative;
		z-index: 1;
	}

	.listing-card__amount {
		font-weight: var(--weight-bold);
		font-variant-numeric: tabular-nums;
	}

	.listing-card__info {
		position: relative;
		z-index: 1;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 48px;
		height: 48px;
		padding: 0;
		margin-top: var(--space-4);
		color: var(--text-secondary);
		cursor: pointer;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-round);
	}

	.listing-card__info[aria-expanded='true'] {
		color: var(--text-body);
		border-color: var(--border-strong);
	}

	.listing-card__details {
		padding-top: var(--space-4);
		margin-top: var(--space-4);
		font-size: var(--text-row-secondary);
		border-top: var(--border-w-hair) solid var(--border-default);
	}

	.listing-card__secondary :global(a),
	.listing-card__secondary :global(button) {
		position: relative;
		z-index: 1;
	}

	@container (width >= 1024px) {
		.listing-card {
			display: none;
		}
	}
</style>
