<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Badge from '#lib/components/Badge.svelte';
	import Field from '#lib/components/Field.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import SavedFilters from '#lib/components/SavedFilters.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { formatShortDay } from '#lib/datetime.ts';
	import { PAYROLL_STATUS_LABELS } from '#lib/labels.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const filters = $derived(data.runs.filters);

	function pageHref(pageNumber: number): string {
		const kept = [...page.url.searchParams].filter(([name]) => 'pagina' !== name);
		const turned = 1 === pageNumber ? [] : [['pagina', String(pageNumber)]];
		return `?${new URLSearchParams([...kept, ...turned])}`;
	}
</script>

<svelte:head>
	<title>Nómina · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Nómina">
			{#snippet actions()}
				<ListAction label="Registrar pago" href={resolve('/(app)/nomina/nueva')} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	<ListSearchForm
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
	<div class="count">
		<p class="meta">
			{data.runs.total}
			{1 === data.runs.total ? 'liquidación' : 'liquidaciones'}
		</p>
		{#if data.filtersRestored}<SavedFilters />{/if}
	</div>

	{#if 0 === data.runs.runs.length}
		<div class="empty">
			<p class="meta">Ninguna liquidación coincide con la búsqueda.</p>
		</div>
	{:else}
		<table class="table">
			<thead>
				<tr>
					<th>Semana</th>
					<th>Fecha</th>
					<th>Empleado</th>
					<th>Estado</th>
				</tr>
			</thead>
			<tbody>
				{#each data.runs.runs as run (run.id)}
					<tr>
						<td class="nowrap">
							<a class="row-link" href={resolve('/(app)/nomina/[id]', { id: String(run.id) })}>
								{run.weekNumber} · {run.year}
							</a>
						</td>
						<td class="nowrap">
							{null === run.paymentDate ? '' : formatShortDay(run.paymentDate)}
						</td>
						<td>{run.employeeName}</td>
						<td>
							<Badge tone={'PAID' === run.status ? 'success' : undefined}>
								{PAYROLL_STATUS_LABELS[run.status]}
							</Badge>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>

		<div class="pages">
			<Pagination current={filters.page} count={data.runs.pageCount} href={pageHref} />
		</div>
	{/if}
</Screen>

<style>
	p {
		margin: 0;
	}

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

	.pages {
		margin-top: var(--space-8);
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
		vertical-align: top;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.count {
		display: flex;
		gap: var(--space-6);
		align-items: center;
		justify-content: space-between;
		margin-bottom: var(--space-7);
	}

	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		margin-top: var(--space-12);
		text-align: center;
	}
</style>
