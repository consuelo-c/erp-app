<script lang="ts">
	// PROTOTYPE for #1204, throwaway: what the reviewer sees; each variant frames it and its buttons.
	import Field from '#lib/components/Field.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import { formatInteger } from '#lib/format.ts';
	import History from './History.svelte';
	import Novedades from './Novedades.svelte';
	import { day, type Count, type Sheet, type SheetProduct } from './state.svelte';

	interface Props {
		sheet: Sheet;
		product: SheetProduct;
		pending: Count;
		rejectNote: string;
		isRejecting: boolean;
	}

	let { sheet, product, pending, rejectNote = $bindable(), isRejecting }: Props = $props();

	const difference = $derived(pending.quantity - product.stock);
	const id = $props.id();
</script>

<div class="headline">
	<span class="headline__qty">{formatInteger(pending.quantity)}</span>
	<span class={['headline__diff', 0 > difference && 'is-less', 0 < difference && 'is-more']}>
		{0 < difference ? '+' : ''}{formatInteger(difference)} frente al sistema
	</span>
	<span class="meta">Contó {pending.by} · {day(pending.at)}</span>
	{#if pending.note}<span class="note">«{pending.note}»</span>{/if}
</div>

<ul class="detail-list facts">
	<li><span>En el sistema ahora</span><span>{formatInteger(product.stock)}</span></li>
	<li class="detail-list__row--plain">
		<span>Al contar: en el sistema</span><span>{formatInteger(pending.snapshot.stock)}</span>
	</li>
	<li class="detail-list__row--plain">
		<span>Al contar: alquilados</span><span>{formatInteger(pending.snapshot.onRent)}</span>
	</li>
	<li class="detail-list__row--plain">
		<span>Al contar: en novedades</span><span><Novedades facts={pending.snapshot} /></span>
	</li>
</ul>

{#if isRejecting}
	<div class="reject">
		<Field label="Motivo del rechazo (opcional)" id="{id}-reject">
			<Textarea id="{id}-reject" rows={2} bind:value={rejectNote} />
		</Field>
	</div>
{/if}

<History counts={sheet.history(product.id)} />

<style>
	.headline {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		margin-bottom: var(--space-8);
	}

	.headline__qty {
		font-size: var(--text-display);
		font-weight: var(--weight-bold);
		font-variant-numeric: tabular-nums;
	}

	.headline__diff {
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
	}

	.is-less {
		color: var(--error-fg);
	}

	.is-more {
		color: var(--success-fg);
	}

	.note {
		font-size: var(--text-sm);
	}

	.facts > li {
		min-height: 36px;
		font-size: var(--text-sm);
	}

	.reject {
		margin-top: var(--space-8);
	}
</style>
