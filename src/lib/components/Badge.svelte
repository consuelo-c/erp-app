<script lang="ts" module>
	import type { ProductCountStatus } from '#lib/server/services/inventory.ts';
	import type { OrderStatus } from '#lib/server/services/orders.ts';
	import type { QuoteState } from '#lib/quotes.ts';

	type StatusTone =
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

	type Tone = 'success' | 'info' | 'warning' | 'error' | StatusTone;

	const TONE_SYMBOLS: Record<Tone, string> = {
		confirmed: '●',
		picked: '▣',
		'out-delivery': '➜',
		delivered: '✓',
		'out-pickup': '↩',
		completed: '◆',
		cancelled: '×',
		success: '✓',
		warning: '!',
		info: 'i',
		error: '×'
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		tone?: Tone;
		children: Snippet;
	}

	let { tone, children }: Props = $props();
</script>

<span class={['badge', tone && `badge--${tone}`]}>
	{#if tone && TONE_SYMBOLS[tone]}<span class="badge__symbol" aria-hidden="true">
			{TONE_SYMBOLS[tone]}
		</span>{/if}
	{@render children()}
</span>

<style>
	.badge {
		display: inline-flex;
		gap: 6px;
		align-items: center;
		padding: 3px 10px 3px 8px;
		font: var(--type-badge);
		color: var(--text-secondary);
		white-space: nowrap;
		background: var(--surface-subtle);
		border: var(--border-w-hair) solid currentcolor;
		border-radius: var(--radius-pill);
	}

	.badge__symbol {
		flex: none;
		font-size: var(--text-label);
		line-height: 1;
	}

	.badge--success {
		color: var(--message-success-fg);
		background: var(--message-success-bg);
	}

	.badge--info {
		color: var(--message-info-fg);
		background: var(--message-info-bg);
	}

	.badge--warning {
		color: var(--message-warning-fg);
		background: var(--message-warning-bg);
	}

	.badge--error {
		color: var(--message-error-fg);
		background: var(--message-error-bg);
	}

	.badge--confirmed {
		color: var(--status-confirmed-fg);
		background: var(--status-confirmed-bg);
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
