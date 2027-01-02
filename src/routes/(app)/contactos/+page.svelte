<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Field from '#lib/components/Field.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { formatListCount } from '#lib/format.ts';
	import { BANNED, EMPLOYEE_FILTER, noMatchText } from '#lib/contact-labels.ts';
	import type { PageProps } from './$types';
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import { getActiveSort, type SortDirection } from '#lib/list-sort.ts';
	import ListingVariantA from './ListingVariantA.prototype.svelte';
	import ListingVariantB from './ListingVariantB.prototype.svelte';
	import ListingVariantC from './ListingVariantC.prototype.svelte';

	let { data }: PageProps = $props();

	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');
	const sort = $derived(
		page.url.searchParams.has('orden')
			? getActiveSort(
			{
				sort: page.url.searchParams.get('orden') ?? undefined,
				direction: (page.url.searchParams.get('dir') as SortDirection | null) ?? undefined
			},
			'name'
		)
			: { column: 'name', direction: 'asc' as const }
	);
	const sortedContacts = $derived.by(() => {
		const key = (contact: (typeof data.contacts)[number]): string =>
			'phone' === sort.column ? (contact.phone ?? '') : contact.fullName;
		const sign = 'desc' === sort.direction ? -1 : 1;
		return [...data.contacts].sort((a, b) => sign * key(a).localeCompare(key(b), 'es'));
	});

	const filters = $derived(data.filters);
	const isFiltered = $derived('' !== filters.search || undefined !== filters.label);
	const isEmpty = $derived(!isFiltered && 0 === data.contacts.length);

	const filterOptions = $derived([{ key: EMPLOYEE_FILTER, name: 'Empleado' }, ...data.labels]);
	const noneText = $derived(
		noMatchText(
			filters.search,
			filterOptions.find(({ key }) => key === filters.label)
		)
	);
	const countLabel = $derived(
		formatListCount(data.total, ['contacto', 'contactos'], {
			page: filters.page,
			pageCount: data.pageCount
		})
	);
</script>

<svelte:head>
	<title>Contactos · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Contactos">
			{#snippet actions()}
				<ListAction label="Nuevo contacto" href={resolve('/(app)/contactos/nuevo')} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if page.url.searchParams.has('guardado')}
		<div class="saved"><Notice tone="success">Contacto guardado con éxito</Notice></div>
	{/if}

	{#if isEmpty}
		<div class="empty">
			<p><strong>Aún no hay contactos</strong></p>
			<p class="meta">Crea el primero con Nuevo contacto.</p>
		</div>
	{:else}
		<ListSearchForm
			fieldNames={['etiqueta']}
			clearHref="{resolve('/(app)/contactos')}?limpiar"
			text={{
				label: 'Nombre, teléfono, usuario (WA) o NIT',
				placeholder: 'Ej. Restrepo, 310 442 o 900 123',
				value: filters.search
			}}
		>
			{#snippet fields()}
				<Field label="Etiqueta" id="search-etiqueta">
					<Select id="search-etiqueta" name="etiqueta" value={filters.label ?? ''}>
						<option value="">Todas</option>
						{#each filterOptions as { key, name } (key)}
							<option value={key} class:banned={BANNED === key}>{name}</option>
						{/each}
					</Select>
				</Field>
			{/snippet}
		</ListSearchForm>

		{#if 0 === data.contacts.length}
			<div class="none">
				<p class="meta">{noneText}</p>
			</div>
		{:else}
			{#if 'B' === variant}
				<ListingVariantB contacts={sortedContacts} labels={data.labels} {sort} />
			{:else if 'C' === variant}
				<ListingVariantC contacts={sortedContacts} labels={data.labels} {sort} />
			{:else}
				<ListingVariantA contacts={sortedContacts} labels={data.labels} {sort} />
			{/if}
			<div class="note">
				<p>{countLabel}</p>
			</div>
			<Pagination current={filters.page} count={data.pageCount} />
		{/if}
	{/if}
</Screen>

<PrototypeSwitcher
	current={variant}
	variants={[
		{ key: 'A', name: 'Ledger' },
		{ key: 'B', name: 'Two-line rows' },
		{ key: 'C', name: 'Action column' }
	]}
/>

<style>
	.banned {
		font-weight: var(--weight-bold);
	}

	p {
		margin: 0;
	}

	.saved {
		margin-bottom: var(--space-5);
	}

	.empty {
		display: grid;
		place-content: center;
		height: 100%;
		text-align: center;
	}

	.none {
		display: flex;
		flex-direction: column;
		gap: var(--space-8);
		align-items: center;
		padding-top: var(--space-14);
		text-align: center;
	}

	.note {
		display: flex;
		gap: var(--space-6);
		align-items: center;
		justify-content: space-between;
		margin-top: var(--space-6);
	}
</style>
