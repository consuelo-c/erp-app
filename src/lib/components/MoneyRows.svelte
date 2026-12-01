<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatBalance } from '$lib/format';
	import type { MoneyRow } from '$lib/server/services/order-money';

	// The money statement's rows, below an order's Subtotal, Descuento and Transporte: `<li>`s of a
	// `detail-list`, or the Remisión's `print-row`s with `print`. `credit` paints what the company owes
	// the client green; `linkedReceivableId` links the cuenta de cobro's row to it.
	interface Props {
		rows: MoneyRow[];
		credit?: boolean;
		linkedReceivableId?: number | null;
		print?: boolean;
	}

	let { rows, credit = false, linkedReceivableId = null, print = false }: Props = $props();
</script>

{#each rows as row (row.kind)}
	{@const amount = null === row.amount ? '' : formatBalance(row.amount)}
	{#if print}
		<div
			class={[
				'print-row',
				row.isStrong && 'print-row--strong',
				'total' === row.kind && 'print-total'
			]}
		>
			<span>{row.label}</span><span>{amount}</span>
		</div>
	{:else}
		<li
			class={[
				row.isStrong ? 'detail-list__row--strong' : 'detail-list__row--plain',
				'depositAgreed' === row.kind && 'deposit'
			]}
		>
			<span
				>{#if 'receivable' === row.kind && null !== linkedReceivableId}<a
						href={resolve('/(app)/cuentas-de-cobro/[id]', { id: String(linkedReceivableId) })}
						>{row.label}</a
					>{:else}{row.label}{/if}</span
			><span class={{ credit: credit && 'owedToClient' === row.kind }}>{amount}</span>
		</li>
	{/if}
{/each}

<style>
	/* Through the row, so the amount's span keeps a bare class (the screens' tests read it). */
	li :global(.credit) {
		color: var(--success-fg);
	}

	.deposit {
		margin-top: var(--space-4);
	}
</style>
