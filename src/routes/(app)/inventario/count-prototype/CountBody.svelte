<script lang="ts">
	// PROTOTYPE for #1204, throwaway: the count form's facts and fields; each variant frames it.
	import Field from '#lib/components/Field.svelte';
	import Input from '#lib/components/Input.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import { formatInteger } from '#lib/format.ts';
	import History from './History.svelte';
	import Novedades from './Novedades.svelte';
	import { day, type Sheet, type SheetProduct } from './state.svelte';

	interface Props {
		sheet: Sheet;
		product: SheetProduct;
		quantity: number | null;
		note: string;
		isBig?: boolean;
	}

	let {
		sheet,
		product,
		quantity = $bindable(),
		note = $bindable(),
		isBig = false
	}: Props = $props();

	const last = $derived(sheet.approved(product.id));
	const facts = $derived(sheet.facts(product));
	const isEditing = $derived(undefined !== sheet.pending(product.id));
	const id = $props.id();
</script>

{#if isEditing}
	<p class="editing">Estás editando tu conteo pendiente.</p>
{/if}

<ul class="detail-list facts">
	<li><span>En el sistema</span><span>{formatInteger(product.stock)}</span></li>
	<li>
		<span>Último conteo</span>
		<span>
			{#if last}{formatInteger(last.quantity)} · {last.by} · {day(last.at)}{:else}—{/if}
		</span>
	</li>
	<li><span>Actualmente alquilados</span><span>{formatInteger(facts.onRent)}</span></li>
	<li><span>En novedades</span><span><Novedades {facts} /></span></li>
</ul>

<div class="form-stack fields">
	{#if isBig}
		<div class="big">
			<label class="big__label" for="{id}-qty">Cantidad contada</label>
			<div class="big__row">
				<button
					type="button"
					class="big__step"
					onclick={() => (quantity = Math.max(0, (quantity ?? 0) - 1))}
				>
					−
				</button>
				<input
					class="big__input"
					id="{id}-qty"
					type="number"
					inputmode="numeric"
					min="0"
					bind:value={quantity}
				/>
				<button type="button" class="big__step" onclick={() => (quantity = (quantity ?? 0) + 1)}>
					+
				</button>
			</div>
		</div>
	{:else}
		<Field label="Cantidad contada" id="{id}-qty" hint="Todas las unidades que tiene la empresa">
			<Input id="{id}-qty" type="number" inputmode="numeric" min="0" bind:value={quantity} />
		</Field>
	{/if}
	<Field label="Notas (opcional)" id="{id}-note">
		<Textarea id="{id}-note" rows={2} bind:value={note} />
	</Field>
</div>

<History counts={sheet.history(product.id)} />

<style>
	.editing {
		margin: 0 0 var(--space-4);
		font-size: var(--text-sm);
		color: var(--warning-fg);
	}

	.facts > li {
		min-height: 36px;
		font-size: var(--text-sm);
	}

	.fields {
		margin-top: var(--space-8);
	}

	.big__label {
		display: block;
		margin-bottom: var(--space-3);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		text-align: center;
	}

	.big__row {
		display: grid;
		grid-template-columns: 64px 1fr 64px;
		gap: var(--space-4);
	}

	.big__step {
		height: 64px;
		font-size: 28px;
		background: var(--surface-subtle);
		border: var(--border-w-hair) solid var(--border-default);
		border-radius: var(--radius-input);
	}

	.big__input {
		width: 100%;
		min-width: 0;
		height: 64px;
		font-size: var(--text-display);
		font-weight: var(--weight-bold);
		text-align: center;
		border: var(--border-w-strong) solid var(--border-strong);
		border-radius: var(--radius-input);
	}
</style>
