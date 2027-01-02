<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Badge from '#lib/components/Badge.svelte';
	import Field from '#lib/components/Field.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import LabelledIcon from '#lib/components/LabelledIcon.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import ListingCard from '#lib/components/ListingCard.svelte';
	import ListingTable, { type ListingColumn } from '#lib/components/ListingTable.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import NotesMark from '#lib/components/NotesMark.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import PillLink from '#lib/components/PillLink.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { catalogName } from '#lib/catalog.ts';
	import { formatInteger, formatListCount, formatPesos } from '#lib/format.ts';
	import { CATEGORY_ICONS, CATEGORY_LABELS, PRODUCT_STATUS_LABELS } from '#lib/labels.ts';
	import type { ListedProduct } from '#lib/server/services/products.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const COLUMNS: ListingColumn[] = [
		{ key: 'category', label: 'Categoría' },
		{ key: 'name', label: 'Producto', sort: 'name', main: true },
		{ key: 'badges', label: 'Etiquetas', badges: true },
		{ key: 'price', label: 'Precio/día', sort: 'price', end: true },
		{ key: 'stock', label: 'Inventario', sort: 'stock', end: true }
	];

	const filters = $derived(data.filters);
	const sort = $derived(
		undefined === filters.sort
			? { column: 'name', direction: 'asc' as const }
			: { column: filters.sort, direction: filters.direction ?? ('asc' as const) }
	);
	const isFiltered = $derived(
		'' !== filters.search || undefined !== filters.category || 'activos' !== filters.status
	);
	const isEmpty = $derived(!isFiltered && 0 === data.products.length);

	const countLabel = $derived(
		formatListCount(data.total, ['producto', 'productos'], {
			page: filters.page,
			pageCount: data.pageCount
		})
	);

	const openHref = (product: ListedProduct) =>
		resolve('/(app)/productos/[id]', { id: String(product.id) });
</script>

<svelte:head>
	<title>Productos · Banquetes Consuelo C</title>
</svelte:head>

{#snippet badgeList(product: ListedProduct)}
	{#if !product.isActive}<Badge>Inactivo</Badge>{/if}
	{#if product.hasNotes}<NotesMark />{/if}
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Productos">
			{#snippet actions()}
				{#if data.canEdit}
					<ListAction label="Nuevo producto" href={resolve('/(app)/productos/nuevo')} />
				{/if}
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if page.url.searchParams.has('guardado')}
		<div class="saved"><Notice tone="success">Producto guardado con éxito</Notice></div>
	{/if}

	{#if isEmpty}
		<div class="empty">
			<p>Aún no hay productos.</p>
			{#if data.canEdit}
				<p class="meta">Crea el primero con Nuevo producto.</p>
			{/if}
		</div>
	{:else}
		<ListSearchForm
			fieldNames={['categoria', 'estado']}
			clearHref="{resolve('/(app)/productos')}?limpiar"
			text={{
				label: 'Nombre o variante',
				placeholder: 'Ej. Silla Tiffany',
				value: filters.search
			}}
		>
			{#snippet fields()}
				<Field label="Categoría" id="search-categoria">
					<Select id="search-categoria" name="categoria" value={filters.category ?? ''}>
						<option value="">Todas</option>
						{#each Object.entries(CATEGORY_LABELS) as [category, label] (category)}
							<option value={category}>{label}</option>
						{/each}
					</Select>
				</Field>
				<Field label="Estado" id="search-estado">
					<Select id="search-estado" name="estado" value={filters.status}>
						{#each Object.entries(PRODUCT_STATUS_LABELS) as [status, label] (status)}
							<option value={status}>{label}</option>
						{/each}
					</Select>
				</Field>
			{/snippet}
		</ListSearchForm>

		{#if 0 === data.products.length}
			<div class="none">
				<p class="meta">Ningún producto coincide con estos filtros.</p>
			</div>
		{:else}
			{#each data.products as product (product.id)}
				<ListingCard href={openHref(product)}>
					{#snippet badges()}{@render badgeList(product)}{/snippet}
					{catalogName(product)}
					{#snippet secondary()}
						<div>{CATEGORY_LABELS[product.category]}</div>
						<div>{formatInteger(product.totalQuantity)} en inventario</div>
					{/snippet}
					{#snippet action()}
						{#if product.websiteUrl}
							<IconButton
								href={product.websiteUrl}
								icon="external-link"
								label="Abrir página"
								size="lg"
								target="_blank"
								rel="noopener"
							/>
						{:else}
							<span class="price">{formatPesos(product.rentalPrice)}</span>
						{/if}
					{/snippet}
				</ListingCard>
			{/each}
			<ListingTable
				columns={COLUMNS}
				rows={data.products}
				rowKey={(product) => product.id}
				active={sort}
				href={openHref}
				actionsLabel="Abrir página"
			>
				{#snippet cell(product, column)}
					{#if 'category' === column.key}
						<LabelledIcon
							name={CATEGORY_ICONS[product.category]}
							label={CATEGORY_LABELS[product.category]}
						/>
					{:else if 'name' === column.key}
						{catalogName(product)}
					{:else if 'price' === column.key}
						{formatPesos(product.rentalPrice)}
					{:else}
						{formatInteger(product.totalQuantity)}
					{/if}
				{/snippet}
				{#snippet badges(product)}{@render badgeList(product)}{/snippet}
				{#snippet actions(product)}
					{#if product.websiteUrl}
						<PillLink href={product.websiteUrl} target="_blank" rel="noopener">
							<Icon name="external-link" />Abrir página
						</PillLink>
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

	.price {
		font-weight: var(--weight-bold);
		font-variant-numeric: tabular-nums;
	}
</style>
