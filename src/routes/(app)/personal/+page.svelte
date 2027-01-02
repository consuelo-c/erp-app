<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Badge from '#lib/components/Badge.svelte';
	import Field from '#lib/components/Field.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import ListingCard from '#lib/components/ListingCard.svelte';
	import ListingTable, { type ListingColumn } from '#lib/components/ListingTable.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import NotesMark from '#lib/components/NotesMark.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { formatCivilDate } from '#lib/datetime.ts';
	import { formatListCount } from '#lib/format.ts';
	import { EMPLOYEE_STATUS_LABELS } from '#lib/labels.ts';
	import type { RosterEmployee } from '#lib/server/services/employees.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const COLUMNS: ListingColumn[] = [
		{ key: 'name', label: 'Nombre', sort: 'name', main: true },
		{ key: 'position', label: 'Cargo', sort: 'position' },
		{ key: 'status', label: 'Estado', sort: 'status' },
		{ key: 'start', label: 'Fecha de ingreso', sort: 'start' },
		{ key: 'end', label: 'Fecha de retiro', sort: 'end' }
	];

	const filters = $derived(data.filters);
	const sort = $derived(
		undefined === filters.sort
			? { column: 'name', direction: 'asc' as const }
			: { column: filters.sort, direction: filters.direction ?? ('asc' as const) }
	);
	const isFiltered = $derived(undefined !== filters.text || 'activos' !== filters.status);
	const isEmpty = $derived(!isFiltered && 0 === data.employees.length);

	const countLabel = $derived(
		formatListCount(data.total, ['empleado', 'empleados'], {
			page: filters.page,
			pageCount: data.pageCount
		})
	);

	const openHref = (employee: RosterEmployee) =>
		resolve('/(app)/personal/[id]', { id: String(employee.id) });
</script>

<svelte:head>
	<title>Personal · Banquetes Consuelo C</title>
</svelte:head>

{#snippet badgeList(employee: RosterEmployee)}
	{#if !employee.isEmployed}<Badge>Retirado</Badge>{/if}
	{#if employee.hasNotes}<NotesMark />{/if}
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Personal">
			{#snippet actions()}
				<ListAction label="Nuevo empleado" href={resolve('/(app)/personal/nuevo')} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if page.url.searchParams.has('guardado')}
		<div class="saved"><Notice tone="success">Empleado guardado con éxito</Notice></div>
	{/if}

	{#if isEmpty}
		<div class="empty">
			<p><strong>Aún no hay empleados</strong></p>
			<p class="meta">Crea el primero con Nuevo empleado.</p>
		</div>
	{:else}
		<ListSearchForm
			fieldNames={['estado']}
			clearHref="{resolve('/(app)/personal')}?limpiar"
			text={{ label: 'Nombre o cédula', placeholder: 'Ej. Ana Pérez', value: filters.text }}
		>
			{#snippet fields()}
				<Field label="Estado" id="search-estado">
					<Select id="search-estado" name="estado" value={filters.status}>
						{#each Object.entries(EMPLOYEE_STATUS_LABELS) as [status, label] (status)}
							<option value={status}>{label}</option>
						{/each}
					</Select>
				</Field>
			{/snippet}
		</ListSearchForm>

		{#if 0 === data.employees.length}
			<div class="none">
				<p class="meta">Ningún empleado coincide con estos filtros.</p>
			</div>
		{:else}
			{#each data.employees as employee (employee.id)}
				<ListingCard href={openHref(employee)}>
					{#snippet badges()}{@render badgeList(employee)}{/snippet}
					{employee.fullName}
					{#snippet secondary()}
						<div>{employee.position}</div>
						<div>
							Desde {formatCivilDate(employee.start)}{#if employee.end}
								· hasta {formatCivilDate(employee.end)}{/if}
						</div>
					{/snippet}
				</ListingCard>
			{/each}
			<ListingTable
				columns={COLUMNS}
				rows={data.employees}
				rowKey={(employee) => employee.id}
				active={sort}
				href={openHref}
			>
				{#snippet cell(employee, column)}
					{#if 'name' === column.key}
						{employee.fullName}
						{#if employee.hasNotes}<NotesMark />{/if}
					{:else if 'position' === column.key}
						{employee.position}
					{:else if 'status' === column.key}
						<Badge tone={employee.isEmployed ? 'success' : undefined}>
							{employee.isEmployed ? 'Activo' : 'Retirado'}
						</Badge>
					{:else if 'start' === column.key}
						{formatCivilDate(employee.start)}
					{:else}
						{null === employee.end ? '' : formatCivilDate(employee.end)}
					{/if}
				{/snippet}
			</ListingTable>
			<ListCount>{countLabel}</ListCount>
			<Pagination current={filters.page} count={data.pageCount} />
		{/if}
	{/if}
</Screen>

<style>
	p {
		margin: 0;
	}

	.saved {
		margin-bottom: var(--space-5);
	}

	.empty,
	.none {
		display: grid;
		place-content: center;
		height: 100%;
		text-align: center;
	}
</style>
