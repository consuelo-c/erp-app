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
	import Notice from '#lib/components/Notice.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { formatListCount } from '#lib/format.ts';
	import { LOGIN_STATUS_LABELS, ROLE_LABELS } from '#lib/labels.ts';
	import type { Login } from '#lib/server/services/logins.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const COLUMNS: ListingColumn[] = [
		{ key: 'username', label: 'Usuario', sort: 'username', main: true },
		{ key: 'employee', label: 'Empleado', sort: 'employee' },
		{ key: 'roles', label: 'Roles', sort: 'roles' },
		{ key: 'status', label: 'Estado', sort: 'status' }
	];

	const filters = $derived(data.filters);
	const sort = $derived(
		undefined === filters.sort
			? { column: 'username', direction: 'asc' as const }
			: { column: filters.sort, direction: filters.direction ?? ('asc' as const) }
	);
	const isFiltered = $derived(undefined !== filters.text || 'activos' !== filters.status);
	const isEmpty = $derived(!isFiltered && 1 >= data.logins.length);

	const countLabel = $derived(
		formatListCount(data.total, ['login', 'logins'], {
			page: filters.page,
			pageCount: data.pageCount
		})
	);

	const openHref = (login: Login) => resolve('/(app)/logins/[id]', { id: String(login.id) });
	const rolesOf = (login: Login) => login.roles.map((role) => ROLE_LABELS[role]).join(' · ');

	const NOTICES: Record<string, string | undefined> = {
		creado: 'Login creado con éxito',
		actualizado: 'Login actualizado con éxito',
		contrasena: 'Contraseña restablecida con éxito',
		reasignado: 'Login reasignado con éxito',
		desactivado: 'Login desactivado con éxito',
		reactivado: 'Login reactivado con éxito'
	};
	const notice = $derived(NOTICES[page.url.searchParams.get('aviso') ?? '']);
</script>

<svelte:head>
	<title>Logins · Banquetes Consuelo C</title>
</svelte:head>

{#snippet badgeList(login: Login)}
	{#if !login.isActive}<Badge>Inactivo</Badge>{/if}
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Logins">
			{#snippet actions()}
				<ListAction label="Nuevo login" href={resolve('/(app)/logins/nuevo')} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if notice}
		<div class="saved"><Notice tone="success">{notice}</Notice></div>
	{/if}

	{#if isEmpty}
		<div class="empty">
			<p><strong>Aún no hay más logins</strong></p>
			<p class="meta">Crea uno con Nuevo login.</p>
		</div>
	{:else}
		<ListSearchForm
			fieldNames={['estado']}
			clearHref="{resolve('/(app)/logins')}?limpiar"
			text={{ label: 'Usuario o empleado', placeholder: 'Ej. bodega', value: filters.text }}
		>
			{#snippet fields()}
				<Field label="Estado" id="search-estado">
					<Select id="search-estado" name="estado" value={filters.status}>
						{#each Object.entries(LOGIN_STATUS_LABELS) as [status, label] (status)}
							<option value={status}>{label}</option>
						{/each}
					</Select>
				</Field>
			{/snippet}
		</ListSearchForm>

		{#if 0 === data.logins.length}
			<div class="none">
				<p class="meta">Ningún login coincide con estos filtros.</p>
			</div>
		{:else}
			{#each data.logins as login (login.id)}
				<ListingCard href={openHref(login)}>
					{#snippet badges()}{@render badgeList(login)}{/snippet}
					{login.username}
					{#snippet secondary()}
						<div>{login.employee?.fullName ?? 'Sin empleado'}</div>
						<div>{rolesOf(login)}</div>
					{/snippet}
				</ListingCard>
			{/each}
			<ListingTable
				columns={COLUMNS}
				rows={data.logins}
				rowKey={(login) => login.id}
				active={sort}
				href={openHref}
			>
				{#snippet cell(login, column)}
					{#if 'username' === column.key}
						{login.username}
					{:else if 'employee' === column.key}
						{login.employee?.fullName ?? 'Sin empleado'}
					{:else if 'roles' === column.key}
						{rolesOf(login)}
					{:else}
						<Badge tone={login.isActive ? 'success' : undefined}>
							{login.isActive ? 'Activo' : 'Inactivo'}
						</Badge>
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
