<script lang="ts" module>
	import type { ProductCountStatus } from '#lib/server/services/inventory.ts';
	import type { OrderStatus } from '#lib/server/services/orders.ts';
	import type { QuoteState } from '#lib/quotes.ts';

	type StatusTone =
		| 'draft'
		| 'confirmed'
		| 'picked'
		| 'out-delivery'
		| 'delivered'
		| 'out-pickup'
		| 'completed'
		| 'cancelled';

	export const ORDER_STATUS_TONES: Record<OrderStatus, StatusTone> = {
		CONFIRMED: 'confirmed',
		PICKED: 'picked',
		OUT_FOR_DELIVERY: 'out-delivery',
		DELIVERED: 'delivered',
		OUT_FOR_PICKUP: 'out-pickup',
		COMPLETED: 'completed',
		CANCELLED: 'cancelled'
	};

	export const QUOTE_STATE_TONES: Record<QuoteState, 'success' | 'warning' | 'info' | 'cancelled'> =
		{
			VALID: 'success',
			EXPIRED: 'warning',
			CONVERTED: 'info',
			CANCELLED: 'cancelled'
		};

	export const PRODUCT_COUNT_STATUS_TONES: Record<
		ProductCountStatus,
		'info' | 'success' | 'error'
	> = {
		PENDING: 'info',
		APPROVED: 'success',
		REJECTED: 'error'
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		tone?: 'success' | 'info' | 'warning' | 'error' | StatusTone;
		children: Snippet;
	}

	let { tone, children }: Props = $props();
</script>

<span class={['badge', tone && `badge--${tone}`]}>{@render children()}</span>

<style>
	.badge {
		display: inline-flex;
		gap: 6px;
		align-items: center;
		padding: 3px 10px 3px 8px;
		font: var(--type-badge);
		color: var(--neutral-600);
		white-space: nowrap;
		background: var(--neutral-50);
		border-radius: var(--radius-pill);
	}

	.badge::before {
		flex: none;
		width: 7px;
		height: 7px;
		content: '';
		background: var(--badge-dot, currentcolor);
		border-radius: var(--radius-pill);
	}

	.badge--success {
		color: var(--success-fg);
		background: var(--success-bg);
	}

	.badge--info {
		color: var(--info-fg);
		background: var(--info-bg);
	}

	.badge--warning {
		color: var(--warning-fg);
		background: var(--warning-bg);
	}

	.badge--error {
		color: var(--error-fg);
		background: var(--error-bg);
	}

	.badge--draft {
		color: var(--status-draft-fg);
		background: var(--status-draft-bg);
		box-shadow: inset 0 0 0 1px var(--border-default);
	}

	.badge--confirmed {
		color: var(--status-confirmed-fg);
		background: var(--status-confirmed-bg);
		box-shadow: inset 0 0 0 1px var(--status-confirmed-border);

		--badge-dot: var(--status-confirmed-dot);
	}

	.badge--picked {
		color: var(--status-picked-fg);
		background: var(--status-picked-bg);
	}

	.badge--out-delivery {
		color: var(--status-out-delivery-fg);
		background: var(--status-out-delivery-bg);
	}

	.badge--delivered {
		color: var(--status-delivered-fg);
		background: var(--status-delivered-bg);
	}

	.badge--out-pickup {
		color: var(--status-out-pickup-fg);
		background: var(--status-out-pickup-bg);
	}

	.badge--completed {
		color: var(--status-completed-fg);
		background: var(--status-completed-bg);
	}

	.badge--cancelled {
		color: var(--status-cancelled-fg);
		background: var(--status-cancelled-bg);
	}
</style>
