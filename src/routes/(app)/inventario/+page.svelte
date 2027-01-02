<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onDestroy, onMount } from 'svelte';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { page } from '$app/state';
	import Field from '#lib/components/Field.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import ListingCard from '#lib/components/ListingCard.svelte';
	import ListingTable, { type ListingColumn } from '#lib/components/ListingTable.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { catalogName } from '#lib/catalog.ts';
	import { formatCivilDate, getInstantDate } from '#lib/datetime.ts';
	import type { Refused } from '#lib/form-errors.svelte.ts';
	import { formatInteger, formatListCount } from '#lib/format.ts';
	import { CATEGORY_LABELS } from '#lib/labels.ts';
	import type { CountSheetProduct, CountSheetRow } from '#lib/server/services/inventory.ts';
	import CountPopup from './CountPopup.svelte';
	import ReviewPopup from './ReviewPopup.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const COLUMNS: ListingColumn[] = [
		{ key: 'name', label: 'Producto', sort: 'name', main: true },
		{ key: 'badges', label: 'Etiquetas', badges: true },
		{ key: 'stock', label: 'En sistema', sort: 'stock', end: true },
		{ key: 'quantity', label: 'Cantidad', sort: 'quantity', end: true },
		{ key: 'counter', label: 'Contó' },
		{ key: 'sentAt', label: 'Contado' },
		{ key: 'note', label: 'Notas' }
	];

	const products = $derived(data.products);

	const filters = $derived(data.filters);
	const sort = $derived(
		undefined === filters.sort
			? { column: 'name', direction: 'asc' as const }
			: { column: filters.sort, direction: filters.direction ?? ('asc' as const) }
	);
	const isFiltered = $derived('' !== filters.search || undefined !== filters.category);
	const isEmpty = $derived(!isFiltered && 0 === products.length);

	function isReviewable(read: CountSheetProduct): boolean {
		return null !== read.pending && null === read.allows.approve;
	}

	function canCount(read: CountSheetProduct): boolean {
		return null === read.allows.count || null === read.allows.edit;
	}

	function canOpen(read: CountSheetProduct): boolean {
		return isReviewable(read) || canCount(read);
	}

	let selected = $state<CountSheetProduct | null>(null);
	let isOpen = $state(false);
	let isReviewing = $state(false);
	let refused = $state<Refused>(null);
	let flashed = $state<number | null>(null);
	let loadFailed = $state(false);
	let flashTimer: ReturnType<typeof setTimeout> | undefined;

	function showPopup(read: CountSheetProduct) {
		refused = null;
		isReviewing = isReviewable(read);
		selected = read;
		isOpen = true;
	}

	/* svelte-ignore state_referenced_locally */
	if (data.openProduct && canOpen(data.openProduct)) {
		showPopup(data.openProduct);
	}

	onMount(() => {
		if (page.url.searchParams.has('producto')) {
			const kept = new SvelteURLSearchParams(page.url.search);
			kept.delete('producto');
			const search = 0 < kept.size ? `?${kept}` : '';
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- the path is resolved; only the query is added
			void goto(`${resolve('/(app)/inventario')}${search}`, { replaceState: true });
		}
	});

	async function openCount(productId: number) {
		loadFailed = false;
		try {
			const response = await fetch(resolve('/(app)/inventario/[id]', { id: String(productId) }));
			if (!response.ok) {
				throw new Error(String(response.status));
			}
			const read: CountSheetProduct = await response.json();
			if (!canOpen(read)) {
				await invalidateAll();
				return;
			}
			showPopup(read);
		} catch {
			loadFailed = true;
			await invalidateAll();
		}
	}

	function isTappable(product: CountSheetRow): boolean {
		return 'none' !== product.tap;
	}

	function flash(productId: number) {
		clearTimeout(flashTimer);
		flashed = productId;
		flashTimer = setTimeout(() => (flashed = null), 1600);
	}

	onDestroy(() => clearTimeout(flashTimer));

	const sendCount: SubmitFunction = () => {
		return async ({ result, update }) => {
			if ('failure' === result.type) {
				refused = result.data ?? null;
				await invalidateAll();
				return;
			}
			await update({ reset: false });
			if ('success' === result.type) {
				isOpen = false;
				flash(Number(result.data?.saved));
			}
		};
	};

	const countLabel = $derived(
		formatListCount(data.total, ['producto', 'productos'], {
			page: filters.page,
			pageCount: data.pageCount
		})
	);
</script>

<svelte:head>
	<title>Conteos · Banquetes Consuelo C</title>
</svelte:head>

{#snippet badgeList(product: CountSheetRow)}
	{#if product.pending}
		<Badge tone="warning">
			Conteo pendiente: {formatInteger(product.pending.quantity)} por {product.pending.counter}
		</Badge>
	{:else if product.isRejected}
		<Badge tone="error">Conteo rechazado</Badge>
	{/if}
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Conteos" />
	{/snippet}

	{#if isEmpty}
		<div class="empty">
			<p class="meta">Aún no hay productos.</p>
		</div>
	{:else}
		{#if loadFailed}
			<p class="load-failed" role="alert">No se pudo abrir el conteo. Intenta de nuevo.</p>
		{/if}
		<ListSearchForm
			fieldNames={['categoria']}
			clearHref="{resolve('/(app)/inventario')}?limpiar"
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
			{/snippet}
		</ListSearchForm>

		{#if 0 === products.length}
			<div class="none">
				<p class="meta">Ningún producto coincide con estos filtros.</p>
			</div>
		{:else}
			{#each products as product (product.id)}
				{@const count = product.approved}
				<ListingCard onopen={isTappable(product) ? () => openCount(product.id) : undefined}>
					{#snippet badges()}{@render badgeList(product)}{/snippet}
					{catalogName(product)}
					{#snippet secondary()}
						<div>En sistema {formatInteger(product.stock)}</div>
						{#if count}
							<div>
								Cantidad {formatInteger(count.quantity)} · {count.counter} · {formatCivilDate(
									getInstantDate(count.sentAt)
								)}
							</div>
							{#if count.note}<div>{count.note}</div>{/if}
						{/if}
					{/snippet}
				</ListingCard>
			{/each}
			<ListingTable
				columns={COLUMNS}
				rows={products}
				rowKey={(product) => product.id}
				active={sort}
				onopen={(product) => openCount(product.id)}
				canOpen={isTappable}
				rowClass={(product) => flashed === product.id && 'row--flash'}
			>
				{#snippet cell(product, column)}
					{@const count = product.approved}
					{#if 'name' === column.key}
						{catalogName(product)}
					{:else if 'stock' === column.key}
						{formatInteger(product.stock)}
					{:else if 'quantity' === column.key}
						{count ? formatInteger(count.quantity) : '—'}
					{:else if 'counter' === column.key}
						{count?.counter ?? '—'}
					{:else if 'sentAt' === column.key}
						{count ? formatCivilDate(getInstantDate(count.sentAt)) : '—'}
					{:else}
						<span class="notes">{count ? (count.note ?? '') : '—'}</span>
					{/if}
				{/snippet}
				{#snippet badges(product)}{@render badgeList(product)}{/snippet}
			</ListingTable>
			<ListCount>{countLabel}</ListCount>
			<Pagination current={filters.page} count={data.pageCount} />
		{/if}
	{/if}
</Screen>

{#if selected}
	{#key selected}
		{#if isReviewing}
			<ReviewPopup
				product={selected}
				bind:open={isOpen}
				{refused}
				onsubmit={sendCount}
				onedit={() => {
					refused = null;
					isReviewing = false;
				}}
			/>
		{:else}
			<CountPopup product={selected} bind:open={isOpen} {refused} onsubmit={sendCount} />
		{/if}
	{/key}
{/if}

<style>
	p {
		margin: 0;
	}

	.empty {
		display: grid;
		place-content: center;
		height: 100%;
		text-align: center;
	}

	.load-failed {
		color: var(--message-error-fg);
	}

	.none {
		display: flex;
		flex-direction: column;
		gap: var(--space-8);
		align-items: center;
		padding-top: var(--space-14);
		text-align: center;
	}

	.notes {
		display: inline-block;
		max-width: 220px;
		overflow: hidden;
		text-overflow: ellipsis;
		vertical-align: bottom;
		color: var(--text-secondary);
	}

	:global(tr.row--flash td) {
		animation: flash 1.6s ease-out;
	}

	@keyframes flash {
		from {
			background: var(--message-warning-bg);
		}
	}
</style>
