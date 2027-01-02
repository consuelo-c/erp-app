<script lang="ts">
	import type { Snippet } from 'svelte';
	import Card from './Card.svelte';
	import InfoButton from './InfoButton.svelte';
	import RowLink from './RowLink.svelte';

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

	function toggle() {
		isOpen = !isOpen;
	}
</script>

<div class="listing-card">
	<Card head={badges ? head : undefined}>
		<div class="listing-card__body">
			<div class="listing-card__main">
				{#if href}
					<RowLink {href}>{@render children()}</RowLink>
				{:else if onopen}
					<RowLink onclick={onopen}>{@render children()}</RowLink>
				{:else if details}
					<RowLink expanded={isOpen} onclick={toggle}>{@render children()}</RowLink>
				{:else}
					<span>{@render children()}</span>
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
			<div class="listing-card__info"><InfoButton expanded={isOpen} onclick={toggle} /></div>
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
		font-weight: var(--weight-bold);
		overflow-wrap: anywhere;

		--row-link-weight: var(--weight-bold);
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
		margin-top: var(--space-4);

		--info-size: var(--tap-min);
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
