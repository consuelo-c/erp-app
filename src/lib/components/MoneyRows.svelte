<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { volverSearch } from '#lib/navigation.ts';
	import { formatBalance } from '#lib/format.ts';
	import type { MoneyRow } from '#lib/server/services/order-money.ts';

	interface Props {
		rows: MoneyRow[];
		credit?: boolean;
		linkedReceivableId?: number | null;
		print?: boolean;
		labels?: Partial<Record<MoneyRow['kind'], string>>;
	}

	let {
		rows,
		credit = false,
		linkedReceivableId = null,
		print = false,
		labels = {}
	}: Props = $props();
</script>

{#each rows as row (row.kind)}
	{@const label = labels[row.kind] ?? row.label}
	{@const amount = null === row.amount ? '' : formatBalance(row.amount)}
	{#if print}
		<div
			class={[
				'print-row',
				row.isStrong && 'print-row--strong',
				'total' === row.kind && 'print-total'
			]}
		>
			<span>{label}</span><span>{amount}</span>
		</div>
	{:else}
		<li
			class={[
				row.isStrong ? 'detail-list__row--strong' : 'detail-list__row--plain',
				'depositAgreed' === row.kind && 'deposit'
			]}
		>
			<span>
				{#if 'receivable' === row.kind && null !== linkedReceivableId}<a
						href="{resolve('/(app)/cuentas-de-cobro/[id]', {
							id: String(linkedReceivableId)
						})}{volverSearch(page.url)}"
					>
						{label}
					</a>{:else}{label}{/if}
			</span><span class={{ credit: credit && 'owedToClient' === row.kind }}>{amount}</span>
		</li>
	{/if}
{/each}

<style>
	li > :global(span:last-child) {
		font-family: var(--font-serif);
		font-weight: 600;
		font-variant-numeric: lining-nums tabular-nums;
	}

	li :global(.credit) {
		color: var(--message-success-fg);
	}

	.deposit {
		margin-top: var(--space-4);
	}
</style>
