<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onDestroy, onMount } from 'svelte';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { page } from '$app/state';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import SavedFilters from '#lib/components/SavedFilters.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { catalogName, sortCountSheet } from '#lib/catalog.ts';
	import { formatCivilDate, getInstantDate } from '#lib/datetime.ts';
	import type { Refused } from '#lib/form-errors.svelte.ts';
	import { formatInteger } from '#lib/format.ts';
	import { CATEGORY_ICONS, CATEGORY_LABELS } from '#lib/labels.ts';
	import type { CountSheetProduct } from '#lib/server/services/inventory.ts';
	import CountPopup from './CountPopup.svelte';
	import ReviewPopup from './ReviewPopup.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const products = $derived(sortCountSheet(data.products));

	const filters = $derived(data.filters);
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

	function isTappable(tap: string): boolean {
		return 'none' !== tap;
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

	const noneText = $derived.by(() => {
		const { search, category } = filters;
		const among = category ? ` en ${CATEGORY_LABELS[category]}` : '';
		return '' === search
			? `Aún no hay productos${among}.`
			: `Nada coincide con «${search}»${among}.`;
	});
</script>

<svelte:head>
	<title>Conteos · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Conteos" />
	{/snippet}

	{#if isEmpty}
		<div class="empty">
			<p><strong>Aún no hay productos</strong></p>
		</div>
	{:else}
		{#if loadFailed}
			<p class="load-failed" role="alert">No se pudo abrir el conteo. Intenta de nuevo.</p>
		{/if}
		<ListSearchForm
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
				{#if data.hasRestoredFilters}<SavedFilters />{/if}
				<p class="meta">{noneText}</p>
				<Button href="{resolve('/(app)/inventario')}?limpiar" variant="outlined" inline>
					Ver todos
				</Button>
			</div>
		{:else}
			<div class="scroll">
				<table class="table">
					<thead>
						<tr>
							<th class="sticky">Producto</th>
							<th class="num">En sistema</th>
							<th class="num">Cantidad</th>
							<th>Contó</th>
							<th>Contado</th>
							<th>Notas</th>
						</tr>
					</thead>
					<tbody>
						{#each products as product (product.id)}
							{@const category = CATEGORY_LABELS[product.category]}
							{@const count = product.approved}
							<tr
								class={[
									'row',
									'none' !== product.tap && 'row--tap',
									flashed === product.id && 'row--flash'
								]}
								data-tap={'none' === product.tap ? undefined : product.tap}
								tabindex={isTappable(product.tap) ? 0 : undefined}
								role={isTappable(product.tap) ? 'button' : undefined}
								onclick={isTappable(product.tap) ? () => openCount(product.id) : undefined}
								onkeydown={isTappable(product.tap)
									? (event) => {
											if ('Enter' === event.key || ' ' === event.key) {
												event.preventDefault();
												openCount(product.id);
											}
										}
									: undefined}
							>
								<td class="sticky">
									<span class="name">
										<span class="hint" title={category}>
											<Icon name={CATEGORY_ICONS[product.category]} />
											<span class="visually-hidden">{category}</span>
										</span>
										{catalogName(product)}
									</span>
									{#if product.pending}
										<span class="flag flag--pending">
											⚠ Conteo pendiente: {formatInteger(product.pending.quantity)} por {product
												.pending.counter}
										</span>
									{:else if product.isRejected}
										<span class="flag flag--rejected">✕ Conteo rechazado</span>
									{/if}
								</td>
								<td class="num">{formatInteger(product.stock)}</td>
								<td class="num">{count ? formatInteger(count.quantity) : '—'}</td>
								<td>{count?.counter ?? '—'}</td>
								<td>{count ? formatCivilDate(getInstantDate(count.sentAt)) : '—'}</td>
								<td class="notes">{count ? (count.note ?? '') : '—'}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<div class="below-table">
				<ListCount isRestored={data.hasRestoredFilters}>
					{formatInteger(products.length)}
					{1 === products.length ? 'producto' : 'productos'}
				</ListCount>
			</div>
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
		color: var(--error-fg);
	}

	.none {
		display: flex;
		flex-direction: column;
		gap: var(--space-8);
		align-items: center;
		padding-top: var(--space-14);
		text-align: center;
	}

	.scroll {
		overflow-x: auto;
	}

	.below-table {
		--list-count-margin: var(--space-4) 0 var(--space-10);
	}

	.table {
		width: 100%;
		font-size: var(--text-md);
		white-space: nowrap;
		border-collapse: collapse;
	}

	.table th {
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		text-align: left;
		background: var(--surface-page);
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	.table td {
		height: 48px;
		padding: var(--space-3) var(--space-4);
		background: var(--surface-page);
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.num {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.sticky {
		position: sticky;
		left: 0;
		z-index: 1;
		max-width: 52vw;
		white-space: normal;
		box-shadow: 1px 0 0 var(--border-default);
	}

	.name {
		display: flex;
		gap: var(--space-3);
		align-items: center;
		font-weight: var(--weight-semibold);
	}

	.hint {
		display: inline-flex;
	}

	.flag {
		display: block;
		margin-top: var(--space-1);
		font-size: var(--text-label);
		font-weight: var(--weight-semibold);
	}

	.flag--pending {
		color: var(--warning-fg);
	}

	.flag--rejected {
		color: var(--error-fg);
	}

	.notes {
		max-width: 220px;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--text-secondary);
	}

	.row--tap {
		cursor: pointer;
	}

	.row--flash td {
		animation: flash 1.6s ease-out;
	}

	@keyframes flash {
		from {
			background: var(--warning-bg);
		}
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		white-space: nowrap;
		clip-path: inset(50%);
	}
</style>
