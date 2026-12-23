<script lang="ts">
	// PROTOTYPE for #1204, variant B: no table on the phone; each product is a stacked row
	// (name and quantity, then «Contó · Contado», then the note), grouped by category.
	// The popup takes the whole screen and offers «Enviar y siguiente».
	import { formatInteger } from '#lib/format.ts';
	import { CATEGORY_LABELS } from '#lib/labels.ts';
	import Popup from './Popup.svelte';
	import RowFlags from './RowFlags.svelte';
	import { day, type Sheet, type SheetProduct } from './state.svelte';

	let { sheet, products }: { sheet: Sheet; products: SheetProduct[] } = $props();

	let open = $state<SheetProduct | null>(null);

	const groups = $derived(Object.groupBy(products, (product) => product.category));

	function tap(product: SheetProduct) {
		if ('none' !== sheet.opens(product.id)) {
			open = product;
		}
	}

	function next(after: SheetProduct): SheetProduct | null {
		const index = products.indexOf(after);
		return products.slice(index + 1).find((product) => 'none' !== sheet.opens(product.id)) ?? null;
	}
</script>

{#each Object.entries(groups) as [category, items] (category)}
	<h2 class="group">{CATEGORY_LABELS[category as keyof typeof CATEGORY_LABELS]}</h2>
	<ul class="rows">
		{#each items ?? [] as product (product.id)}
			{@const count = sheet.approved(product.id)}
			<li>
				<button
					type="button"
					class="row"
					id="row-{product.id}"
					disabled={'none' === sheet.opens(product.id)}
					onclick={() => tap(product)}
				>
					<span class="row__name">{product.name}</span>
					<span class={['row__qty', !count && 'row__qty--blank']}>
						{count ? formatInteger(count.quantity) : '—'}
					</span>
					<span class="row__meta">
						{count ? `${count.by} · ${day(count.at)}` : 'Sin contar'}
					</span>
					{#if count?.note}<span class="row__note">{count.note}</span>{/if}
					<span class="row__flags">
						<RowFlags pending={sheet.pending(product.id)} isRejected={sheet.rejected(product.id)} />
					</span>
				</button>
			</li>
		{/each}
	</ul>
{/each}

<Popup
	{sheet}
	product={open}
	shape="full"
	hasNextButton
	onclose={() => (open = null)}
	ondone={(product, goNext) => {
		open = goNext ? next(product) : null;
		if (!open) {
			document.getElementById(`row-${product.id}`)?.scrollIntoView({ block: 'center' });
		}
	}}
/>

<style>
	.group {
		position: sticky;
		top: 0;
		z-index: 1;
		padding: var(--space-4) 0;
		margin: var(--space-8) 0 0;
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		text-transform: uppercase;
		background: var(--surface-page);
	}

	.rows {
		padding: 0;
		margin: 0;
		list-style: none;
		border-top: var(--border-w-strong) solid var(--border-strong);
	}

	.row {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: var(--space-1) var(--space-6);
		width: 100%;
		min-height: 56px;
		padding: var(--space-5) 0;
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.row:disabled {
		cursor: default;
	}

	.row__name {
		font-weight: var(--weight-semibold);
	}

	.row__qty {
		grid-row: span 2;
		align-self: center;
		font-size: var(--text-xl);
		font-weight: var(--weight-bold);
		font-variant-numeric: tabular-nums;
	}

	.row__qty--blank {
		color: var(--text-disabled);
	}

	.row__meta {
		font-size: var(--text-sm);
		color: var(--text-secondary);
	}

	.row__note {
		grid-column: 1 / -1;
		font-size: var(--text-sm);
		font-style: italic;
	}

	.row__flags {
		grid-column: 1 / -1;
	}
</style>
