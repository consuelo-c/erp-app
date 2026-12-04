<script lang="ts">
	import { resolve } from '$app/paths';
	import Button from '$lib/components/Button.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import { formatShortDay } from '$lib/datetime';
	import { formatBalance, formatPesos } from '$lib/format';
	import type { PageProps } from './$types';

	// Everyone holding cash, or a driver's or Sales rep's own row, each opening their envelope:
	// «Depósitos por devolver» once on top, the company's, then a list with «Tiene» on the right on
	// a phone, a table from 1024px.
	let { data }: PageProps = $props();

	const { people, depositsToReturn, allows } = $derived(data.holding);

	function lastHandoverText(date: string | null): string {
		return null === date ? 'Nunca' : formatShortDay(date);
	}
</script>

<svelte:head>
	<title>Efectivo por entregar · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Efectivo por entregar" />
	{/snippet}

	<p class="deposits">
		<span>Depósitos por devolver</span>
		<b class="nowrap">{formatPesos(depositsToReturn)}</b>
	</p>

	{#if 0 === people.length}
		<p class="meta none">Nadie tiene efectivo por entregar.</p>
	{:else}
		<ul class="detail-list phone-only">
			{#each people as person (person.employeeId)}
				<li>
					<a
						class="holder"
						href={resolve('/(app)/efectivo/[persona]', {
							persona: String(person.employeeId)
						})}
					>
						<span class="holder__name">
							<b>{person.name}</b>
							<span class="meta">Última entrega: {lastHandoverText(person.lastHandoverDate)}</span>
						</span>
						<b class="nowrap">{formatBalance(person.balance)}</b>
					</a>
				</li>
			{/each}
		</ul>

		<table class="table desktop-only">
			<thead>
				<tr>
					<th>Persona</th>
					<th class="num">Tiene</th>
					<th>Última entrega</th>
				</tr>
			</thead>
			<tbody>
				{#each people as person (person.employeeId)}
					<tr>
						<td
							><a
								class="row-link"
								href={resolve('/(app)/efectivo/[persona]', {
									persona: String(person.employeeId)
								})}><b>{person.name}</b></a
							></td
						>
						<td class="num nowrap"><b>{formatBalance(person.balance)}</b></td>
						<td class="nowrap">{lastHandoverText(person.lastHandoverDate)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}

	{#if null === allows.record}
		<div class="screen__action">
			<Button href={resolve('/(app)/efectivo/entrega')}>Registrar entrega</Button>
		</div>
	{/if}
</Screen>

<style>
	.desktop-only {
		display: none;
	}

	.deposits {
		display: flex;
		gap: var(--space-5);
		justify-content: space-between;
		padding: var(--space-4) 0;
		margin: 0;
		font-variant-numeric: tabular-nums;
		border-bottom: var(--border-w-strong) solid var(--border-strong);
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
