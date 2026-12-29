<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Input from '#lib/components/Input.svelte';
	import Popup from '#lib/components/Popup.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import { formatInstantDate } from '#lib/datetime.ts';
	import {
		createFormErrors,
		type Refused,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { formatInteger } from '#lib/format.ts';
	import type { CountSheetProduct } from '#lib/server/services/inventory.ts';

	import CountHistory from './CountHistory.svelte';
	import NovedadesText from './NovedadesText.svelte';

	interface Props {
		product: CountSheetProduct;
		open: boolean;
		refused: Refused;
		onsubmit: SubmitFunction;
	}

	let { product, open = $bindable(), refused, onsubmit }: Props = $props();

	const own = $derived(null === product.allows.edit ? product.pending : null);
	/* svelte-ignore state_referenced_locally */
	let quantity = $state(own ? String(own.quantity) : '');
	/* svelte-ignore state_referenced_locally */
	let note = $state(own?.note ?? '');

	const errors = createFormErrors(() => refused);
	provideFormErrors(errors);
	const id = $props.id();
	const formId = `${id}-form`;

	const last = $derived(product.approved);

	function focusField(field: HTMLInputElement) {
		queueMicrotask(() => field.focus());
	}
</script>

<Popup bind:open eyebrow="Contar" title={product.name}>
	{#if own}
		<p class="editing">Estás editando tu conteo pendiente.</p>
	{/if}

	<ul class="detail-list facts">
		<li><span>En el sistema</span><span>{formatInteger(product.stock)}</span></li>
		<li>
			<span>Último conteo</span>
			<span>
				{#if last}
					{formatInteger(last.quantity)} · {last.counter} · {formatInstantDate(last.sentAt)}
				{:else}
					—
				{/if}
			</span>
		</li>
		<li><span>Actualmente alquilados</span><span>{formatInteger(product.onRent)}</span></li>
		<li>
			<span>En novedades</span>
			<span><NovedadesText novedades={product.novedades} /></span>
		</li>
	</ul>

	<form
		id={formId}
		method="POST"
		action={own ? '?/edit' : '?/send'}
		novalidate
		use:enhance={withBannerScroll(onsubmit)}
	>
		<FormBanner message={errors.banner} />
		<input type="hidden" name="productId" value={product.id} />
		{#if own && product.pending}
			<input type="hidden" name="id" value={product.pending.id} />
		{/if}
		<div class="form-stack fields">
			<Field
				label="Cantidad contada"
				id="{id}-quantity"
				hint="Todas las unidades que tiene la empresa"
				error={errors.of('quantity')}
			>
				<Input
					id="{id}-quantity"
					name="quantity"
					inputmode="numeric"
					autocomplete="off"
					aria-invalid={undefined !== errors.of('quantity')}
					bind:value={quantity}
					{@attach focusField}
				/>
			</Field>
			<Field label="Notas (opcional)" id="{id}-note">
				<Textarea id="{id}-note" name="note" rows={2} bind:value={note} />
			</Field>
		</div>
	</form>

	<CountHistory history={product.history} />

	{#snippet actions()}
		<Button type="submit" form={formId} disabled={'' === quantity.trim()}>Enviar conteo</Button>
	{/snippet}
</Popup>

<style>
	.editing {
		margin: 0 0 var(--space-4);
		font-size: var(--text-sm);
		color: var(--message-warning-fg);
	}

	.facts > li {
		min-height: 36px;
		font-size: var(--text-sm);
	}

	:global(.popup__actions > .btn.btn) {
		max-width: none;
	}

	.fields {
		margin-top: var(--space-8);
	}
</style>
