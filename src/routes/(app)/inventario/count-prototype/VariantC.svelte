<script lang="ts">
	// PROTOTYPE for #1204, variant C: a ruled paper sheet, three narrow columns (Producto,
	// Cantidad, Contó) and the date and note folded under the name; a centred card with a big
	// quantity and − / + steppers that, after sending, moves on to the next row like a pen down the page.
	import { formatInteger } from '#lib/format.ts';
	import Popup from './Popup.svelte';
	import RowFlags from './RowFlags.svelte';
	import { shortDay, type Sheet, type SheetProduct } from './state.svelte';

	let { sheet, products }: { sheet: Sheet; products: SheetProduct[] } = $props();

	let open = $state<SheetProduct | null>(null);
	let toast = $state('');

	function tap(product: SheetProduct) {
		if ('none' !== sheet.opens(product.id)) {
			open = product;
		}
	}

	function next(after: SheetProduct): SheetProduct | null {
		const index = products.indexOf(after);
		return products.slice(index + 1).find((product) => 'count' === sheet.opens(product.id)) ?? null;
	}

	const upcoming = $derived(open ? next(open) : null);
</script>

<div class="paper">
	<div class="line line--head">
		<span>Producto</span>
		<span class="num">Cant.</span>
		<span>Contó</span>
	</div>
	{#each products as product (product.id)}
		{@const count = sheet.approved(product.id)}
		<button
			type="button"
			class={['line', open?.id === product.id && 'line--current']}
			id="line-{product.id}"
			disabled={'none' === sheet.opens(product.id)}
			onclick={() => tap(product)}
		>
			<span class="line__name">
				{product.name}
				<span class="line__sub">
					{#if count}{shortDay(count.at)}{#if count.note}
							· ✎ {count.note}{/if}{/if}
				</span>
				<RowFlags pending={sheet.pending(product.id)} isRejected={sheet.rejected(product.id)} />
			</span>
			<span class="num line__qty">{count ? formatInteger(count.quantity) : '____'}</span>
			<span class="line__by">{count?.by ?? ''}</span>
		</button>
	{/each}
</div>

{#if toast}<div class="toast" role="status">{toast}</div>{/if}

<Popup
	{sheet}
	product={open}
	shape="card"
	nextName={upcoming?.name}
	onclose={() => (open = null)}
	ondone={(product, goNext) => {
		toast = `Enviado: ${product.name}`;
		setTimeout(() => (toast = ''), 2000);
		open = goNext ? next(product) : null;
		const target = open ?? product;
		document.getElementById(`line-${target.id}`)?.scrollIntoView({ block: 'center' });
	}}
/>

<style>
	.paper {
		margin-top: var(--space-6);
		background: #fffdf6;
		border: var(--border-w-hair) solid #e8dfc8;
		border-radius: var(--radius-md);
	}

	.line {
		display: grid;
		grid-template-columns: 1fr 56px 64px;
		gap: var(--space-4);
		align-items: start;
		width: 100%;
		min-height: 48px;
		padding: var(--space-4) var(--space-6);
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;
		border-bottom: 1px solid #c9d8ea;
	}

	.line:disabled {
		cursor: default;
	}

	.line--head {
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		cursor: default;
		border-bottom: 2px solid #d98b8b;
	}

	.line--current {
		background: var(--surface-highlight);
	}

	.num {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.line__name {
		font-weight: var(--weight-semibold);
	}

	.line__sub {
		display: block;
		font-size: var(--text-label);
		font-weight: var(--weight-regular);
		color: var(--text-secondary);
	}

	.line__qty {
		font-size: var(--text-lg);
		font-weight: var(--weight-bold);
	}

	.line__by {
		font-size: var(--text-sm);
	}

	.toast {
		position: fixed;
		bottom: 90px;
		left: 50%;
		z-index: 2000;
		padding: var(--space-4) var(--space-8);
		color: #fff;
		background: var(--neutral-800);
		border-radius: var(--radius-pill);
		transform: translateX(-50%);
	}
</style>
