<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge from '#lib/components/Badge.svelte';
	import Field from '#lib/components/Field.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import ListingCard from '#lib/components/ListingCard.svelte';
	import ListingTable, { type ListingColumn } from '#lib/components/ListingTable.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { formatShortDay } from '#lib/datetime.ts';
	import { PAYROLL_STATUS_LABELS } from '#lib/labels.ts';
	import { getActiveSort } from '#lib/list-sort.ts';
	import type { PayrollRunSummary } from '#lib/server/services/payroll.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const COLUMNS: ListingColumn[] = [
		{ key: 'week', label: 'Semana', sort: 'week', main: true },
		{ key: 'date', label: 'Fecha', sort: 'date' },
		{ key: 'employee', label: 'Empleado', sort: 'employee' },
		{ key: 'status', label: 'Estado', sort: 'status' }
	];

	const filters = $derived(data.runs.filters);
	const sort = $derived(getActiveSort(filters, 'date'));

	const openHref = (run: PayrollRunSummary) =>
		resolve('/(app)/nomina/[id]', { id: String(run.id) });
</script>

<svelte:head>
	<title>Nómina · Banquetes Consuelo C</title>
</svelte:head>

{#snippet statusBadge(run: PayrollRunSummary)}
	<Badge tone={'PAID' === run.status ? 'success' : undefined}>
		{PAYROLL_STATUS_LABELS[run.status]}
	</Badge>
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Nómina">
			{#snippet actions()}
				<ListAction label="Registrar pago" href={resolve('/(app)/nomina/nueva')} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	<ListSearchForm
		fieldNames={['estado']}
		clearHref="{resolve('/(app)/nomina')}?limpiar"
		dates={{ from: filters.from, to: filters.to }}
		text={{ label: 'Empleado', placeholder: 'Nombre, documento o teléfono', value: filters.text }}
	>
		{#snippet fields()}
			<Field label="Estado" id="search-estado">
				<Select id="search-estado" name="estado" value={filters.status ?? ''}>
					<option value="">Todos</option>
					<option value="PAID">Pagado</option>
					<option value="DRAFT">Borrador</option>
				</Select>
			</Field>
		{/snippet}
	</ListSearchForm>
	<ListCount>
		{data.runs.total}
		{1 === data.runs.total ? 'liquidación' : 'liquidaciones'}
	</ListCount>

	{#if 0 === data.runs.runs.length}
		<div class="empty">
			<p class="meta">Ninguna liquidación coincide con la búsqueda.</p>
		</div>
	{:else}
		{#each data.runs.runs as run (run.id)}
			<ListingCard href={openHref(run)}>
				{#snippet badges()}{@render statusBadge(run)}{/snippet}
				{run.weekNumber} · {run.year}
				{#snippet secondary()}
					<div>{run.employeeName}</div>
					{#if null !== run.paymentDate}<div>{formatShortDay(run.paymentDate)}</div>{/if}
				{/snippet}
			</ListingCard>
		{/each}
		<ListingTable
			columns={COLUMNS}
			rows={data.runs.runs}
			rowKey={(run) => run.id}
			active={sort}
			href={openHref}
		>
			{#snippet cell(run, column)}
				{#if 'week' === column.key}
					{run.weekNumber} · {run.year}
				{:else if 'date' === column.key}
					{null === run.paymentDate ? '' : formatShortDay(run.paymentDate)}
				{:else if 'employee' === column.key}
					{run.employeeName}
				{:else}
					{@render statusBadge(run)}
				{/if}
			{/snippet}
		</ListingTable>

		<Pagination current={filters.page} count={data.runs.pageCount} />
	{/if}
</Screen>

<style>
	p {
		margin: 0;
	}

	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		margin-top: var(--space-12);
		text-align: center;
	}
</style>
