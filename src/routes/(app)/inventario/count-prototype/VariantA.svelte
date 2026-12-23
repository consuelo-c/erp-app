<script lang="ts">
	// PROTOTYPE for #1204, variant A: /productos' table, five paper columns scrolling sideways
	// under a pinned Producto column; a bottom sheet that closes back to the same row.
	import { formatInteger } from '#lib/format.ts';
	import { CATEGORY_ICONS } from '#lib/labels.ts';
	import Icon from '#lib/components/Icon.svelte';
	import Popup from './Popup.svelte';
	import RowFlags from './RowFlags.svelte';
	import { day, type Sheet, type SheetProduct } from './state.svelte';

	let { sheet, products }: { sheet: Sheet; products: SheetProduct[] } = $props();

	let open = $state<SheetProduct | null>(null);
	let flashed = $state<number | null>(null);

	function tap(product: SheetProduct) {
		if ('none' !== sheet.opens(product.id)) {
			open = product;
		}
	}
</script>

<div class="scroll">
	<table class="table">
		<thead>
			<tr>
				<th class="sticky">Producto</th>
				<th class="num">Cantidad</th>
				<th>Contó</th>
				<th>Contado</th>
				<th>Notas</th>
			</tr>
		</thead>
		<tbody>
			{#each products as product (product.id)}
				{@const count = sheet.approved(product.id)}
				{@const pending = sheet.pending(product.id)}
				<tr
					class={[
						'row',
						flashed === product.id && 'row--flash',
						'none' === sheet.opens(product.id) && 'row--locked'
					]}
					onclick={() => tap(product)}
				>
					<td class="sticky">
						<span class="name">
							<Icon name={CATEGORY_ICONS[product.category]} />
							{product.name}
						</span>
						<RowFlags {pending} isRejected={sheet.rejected(product.id)} />
					</td>
					<td class="num">{count ? formatInteger(count.quantity) : '—'}</td>
					<td>{count?.by ?? '—'}</td>
					<td>{count ? day(count.at) : '—'}</td>
					<td class="notes">{count ? count.note || '' : '—'}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<Popup
	{sheet}
	product={open}
	shape="sheet"
	onclose={() => (open = null)}
	ondone={(product) => {
		open = null;
		flashed = product.id;
		setTimeout(() => (flashed = null), 1500);
	}}
/>

<style>
	.scroll {
		overflow-x: auto;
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

	.notes {
		max-width: 220px;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--text-secondary);
	}

	.row {
		cursor: pointer;
	}

	.row--locked {
		cursor: default;
	}

	.row--flash td {
		background: var(--surface-highlight);
		transition: background 1s;
	}
</style>
