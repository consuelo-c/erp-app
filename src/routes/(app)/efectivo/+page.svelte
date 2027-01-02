<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ActionMenu, { type MenuAction } from '#lib/components/ActionMenu.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import Card from '#lib/components/Card.svelte';
	import Field from '#lib/components/Field.svelte';
	import ListingEmpty from '#lib/components/ListingEmpty.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import ListingCard from '#lib/components/ListingCard.svelte';
	import ListingTable, { type ListingColumn } from '#lib/components/ListingTable.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { allowedAction } from '#lib/allows.ts';
	import { formatCivilDate, formatPeriod } from '#lib/datetime.ts';
	import { formatListCount, formatPesos } from '#lib/format.ts';
	import { getActiveSort, getSortParameters } from '#lib/list-sort.ts';
	import type { HandoverListRow } from '#lib/server/services/cash-handovers.ts';
	import HandoverDetails from './HandoverDetails.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const filters = $derived(data.filters);
	const sort = $derived(getActiveSort(filters));

	const COLUMNS: ListingColumn[] = [
		{ key: 'date', label: 'Fecha', sort: 'date', main: true },
		{ key: 'from', label: 'De', sort: 'from' },
		{ key: 'to', label: 'A', sort: 'to' },
		{ key: 'amount', label: 'Monto', sort: 'amount', end: true },
		{ key: 'deposits', label: 'Depósitos', sort: 'deposits', end: true },
		{ key: 'total', label: 'Total', sort: 'total', end: true },
		{ key: 'info', label: 'ⓘ', info: true }
	];

	const menu = $derived<(MenuAction | false)[]>([
		allowedAction(
			{
				label: 'Mi efectivo',
				icon: 'wallet',
				group: 'money',
				href: resolve('/(app)/efectivo/mi-efectivo')
			},
			data.allows.mine
		),
		allowedAction(
			{
				label: 'Recibir efectivo',
				icon: 'check',
				group: 'money',
				href: resolve('/(app)/efectivo/recibir')
			},
			data.allows.receive
		),
		allowedAction(
			{
				label: 'Cuadre',
				icon: 'clipboard-list',
				group: 'money',
				href: resolve('/(app)/efectivo/cuadre')
			},
			data.allows.count,
			{ showRefused: true }
		)
	]);

	const savedNotice = $derived(
		{ entrega: 'Entrega guardada con éxito', cuadre: 'Cuadre guardado con éxito' }[
			page.url.searchParams.get('guardado') ?? ''
		]
	);

	const countLabel = $derived(
		`${formatListCount(data.count, ['registro', 'registros'], { page: filters.page, pageCount: data.pageCount })} · ${formatPeriod(filters.from, filters.to)}`
	);

	function receiverOf(row: HandoverListRow): string {
		return row.receiver ?? 'Caja';
	}

	function totalOf(row: HandoverListRow): string {
		return row.isCount ? '—' : formatPesos(row.amount + row.depositsAmount);
	}
</script>

<svelte:head>
	<title>Efectivo · Banquetes Consuelo C</title>
</svelte:head>

{#snippet receiverCell(row: HandoverListRow)}
	{#if row.isCount}<Badge tone="info">Cuadre</Badge>{:else}{receiverOf(row)}{/if}
{/snippet}

{#snippet depositsLine()}
	<p class="deposits">
		<span>Depósitos por devolver (de todos los clientes)</span>
		<b class="nowrap">{formatPesos(data.depositsToReturn)}</b>
	</p>
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Efectivo">
			{#snippet actions()}
				<ActionMenu actions={menu} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if undefined !== savedNotice}
		<Notice tone="success">{savedNotice}</Notice>
	{/if}

	{#if !data.hasRecords}
		<ListingEmpty><p>Aún no hay registros.</p></ListingEmpty>
		{@render depositsLine()}
	{:else}
		<ListSearchForm
			fieldNames={0 < data.people.length ? ['persona'] : []}
			clearHref="{resolve('/(app)/efectivo')}?limpiar"
			kept={getSortParameters(filters)}
			dates={{ from: filters.from, to: filters.to, isRequired: true }}
		>
			{#snippet fields()}
				{#if 0 < data.people.length}
					<Field label="Persona" id="search-persona">
						<Select id="search-persona" name="persona" value={String(filters.person ?? '')}>
							<option value="">Todas</option>
							{#each data.people as person (person.employeeId)}
								<option value={String(person.employeeId)}>{person.name}</option>
							{/each}
						</Select>
					</Field>
				{/if}
			{/snippet}
		</ListSearchForm>
		<ListCount>{countLabel}</ListCount>

		{#if 0 === data.handovers.length}
			<ListingEmpty><p>Ningún registro coincide con estos filtros.</p></ListingEmpty>
			{@render depositsLine()}
		{:else}
			{#each data.handovers as row (row.id)}
				<ListingCard>
					{#snippet badges()}
						{row.giver} → {@render receiverCell(row)}
					{/snippet}
					{formatCivilDate(row.handoverDate)}
					{#snippet amount()}{totalOf(row)}{/snippet}
					{#snippet details()}<HandoverDetails {row} />{/snippet}
				</ListingCard>
			{/each}
			<div class="phone-totals">
				<Card>
					{#snippet head()}
						<b>Total del periodo</b>
						<b class="total">{formatPesos(data.totals.total)}</b>
					{/snippet}
					<p class="meta">
						Monto {formatPesos(data.totals.amount)} · Depósitos {formatPesos(
							data.totals.depositsAmount
						)}
					</p>
				</Card>
			</div>
			<ListingTable columns={COLUMNS} rows={data.handovers} rowKey={(row) => row.id} active={sort}>
				{#snippet cell(row, column)}
					{#if 'date' === column.key}
						{formatCivilDate(row.handoverDate)}
					{:else if 'from' === column.key}
						{row.giver}
					{:else if 'to' === column.key}
						{@render receiverCell(row)}
					{:else if 'amount' === column.key}
						{formatPesos(row.amount)}
					{:else if 'deposits' === column.key}
						{row.isCount ? '—' : formatPesos(row.depositsAmount)}
					{:else}
						<b>{totalOf(row)}</b>
					{/if}
				{/snippet}
				{#snippet panel(row)}<HandoverDetails {row} />{/snippet}
				{#snippet footer()}
					<tr>
						<th colspan="3">Total del periodo</th>
						<td class="end">{formatPesos(data.totals.amount)}</td>
						<td class="end">{formatPesos(data.totals.depositsAmount)}</td>
						<td class="end">{formatPesos(data.totals.total)}</td>
						<td></td>
					</tr>
				{/snippet}
			</ListingTable>
			{@render depositsLine()}
			<Pagination current={filters.page} count={data.pageCount} />
		{/if}
	{/if}
</Screen>

<style>
	p {
		margin: 0;
	}

	.total {
		font-variant-numeric: tabular-nums;
	}

	.deposits {
		display: flex;
		gap: var(--space-5);
		justify-content: space-between;
		padding: var(--space-4) 0;
		font-variant-numeric: tabular-nums;
		color: var(--text-secondary);
	}

	.nowrap {
		white-space: nowrap;
	}

	@container (width >= 1024px) {
		.phone-totals {
			display: none;
		}
	}
</style>
