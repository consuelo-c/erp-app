<script lang="ts">
	import { resolve } from '$app/paths';
	import Button from '$lib/components/Button.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import { formatBalance, formatPesos } from '$lib/format';
	import type { PersonWithTab } from '$lib/server/services/cash-handovers';
	import type { PageProps } from './$types';

	// Everyone holding cash or deposits, or a driver's or Sales rep's own row, each opening their
	// statement: a list with the Total on the right on a phone, a table from 1024px, both closed by
	// what the rows add up to.
	let { data }: PageProps = $props();

	const totalOf = (person: PersonWithTab): number => person.pending + person.depositsHeld;
	const sumOf = (pick: (person: PersonWithTab) => number): number =>
		data.holding.reduce((sum, person) => sum + pick(person), 0);
	const totals = $derived({
		pending: sumOf(({ pending }) => pending),
		depositsHeld: sumOf(({ depositsHeld }) => depositsHeld),
		total: sumOf(totalOf)
	});
</script>

<svelte:head>
	<title>Efectivo por entregar · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Efectivo por entregar" />
	{/snippet}

	{#if 0 === data.holding.length}
		<p class="meta none">Nadie tiene efectivo ni depósitos por entregar.</p>
	{:else}
		<ul class="detail-list phone-only">
			{#each data.holding as person (person.employeeId)}
				<li>
					<a
						class="holder"
						href={resolve('/(app)/efectivo/[persona]', {
							persona: String(person.employeeId)
						})}
					>
						<span class="holder__name">
							<b>{person.name}</b>
							<span class="meta">
								Efectivo {formatBalance(person.pending)} · Depósitos {formatPesos(
									person.depositsHeld
								)}
							</span>
						</span>
						<b class="nowrap">{formatBalance(totalOf(person))}</b>
					</a>
				</li>
			{/each}
			<li class="holder holder--total">
				<span class="holder__name">
					<b>Total</b>
					<span class="meta">
						Efectivo {formatBalance(totals.pending)} · Depósitos {formatPesos(totals.depositsHeld)}
					</span>
				</span>
				<b class="nowrap">{formatBalance(totals.total)}</b>
			</li>
		</ul>

		<table class="table desktop-only">
			<thead>
				<tr>
					<th>Persona</th>
					<th class="num">Efectivo</th>
					<th class="num">Depósitos</th>
					<th class="num">Total</th>
				</tr>
			</thead>
			<tbody>
				{#each data.holding as person (person.employeeId)}
					<tr>
						<td
							><a
								class="row-link"
								href={resolve('/(app)/efectivo/[persona]', {
									persona: String(person.employeeId)
								})}><b>{person.name}</b></a
							></td
						>
						<td class="num nowrap">{formatBalance(person.pending)}</td>
						<td class="num nowrap">{formatPesos(person.depositsHeld)}</td>
						<td class="num nowrap"><b>{formatBalance(totalOf(person))}</b></td>
					</tr>
				{/each}
			</tbody>
			<tfoot>
				<tr>
					<th>Total</th>
					<td class="num nowrap"><b>{formatBalance(totals.pending)}</b></td>
					<td class="num nowrap"><b>{formatPesos(totals.depositsHeld)}</b></td>
					<td class="num nowrap"><b>{formatBalance(totals.total)}</b></td>
				</tr>
			</tfoot>
		</table>
	{/if}

	{#if null !== data.recordHref}
		<div class="screen__action">
			<Button href={data.recordHref}>Registrar entrega</Button>
		</div>
	{/if}
</Screen>

<style>
	.desktop-only {
		display: none;
	}

	.none {
		padding: var(--space-14) 0 var(--space-12);
		margin: 0;
		text-align: center;
	}

	.holder {
		display: flex;
		gap: var(--space-5);
		align-items: center;
		justify-content: space-between;
		padding: var(--space-4) 0;
		font-variant-numeric: tabular-nums;
		color: inherit;
		text-decoration: none;
	}

	.holder__name {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.nowrap {
		white-space: nowrap;
	}

	.table {
		width: 100%;
		font-size: var(--text-md);
		border-collapse: collapse;
	}

	.table th {
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		line-height: 1.5;
		color: var(--text-secondary);
		text-align: left;
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	.table td {
		padding: var(--space-4);
		font-variant-numeric: tabular-nums;
		vertical-align: middle;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.table tfoot th,
	.table tfoot td {
		border-top: var(--border-w-strong) solid var(--border-strong);
		border-bottom: none;
	}

	.table .num {
		text-align: right;
	}

	/* The name is the row's link, and its hit area covers the whole row, as on the other lists. */
	.table tbody tr {
		position: relative;
	}

	.row-link {
		color: inherit;
		text-decoration: none;
	}

	.row-link::after {
		position: absolute;
		inset: 0;
		content: '';
	}

	@container (width >= 1024px) {
		.phone-only {
			display: none;
		}

		.desktop-only {
			display: table;
		}
	}
</style>
