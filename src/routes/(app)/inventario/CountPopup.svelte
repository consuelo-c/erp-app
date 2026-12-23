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
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { formatInteger } from '#lib/format.ts';
	import { PRODUCT_COUNT_STATUS_LABELS } from '#lib/labels.ts';
	import type { CountSheetProduct } from '#lib/server/services/inventory.ts';

	interface Props {
		product: CountSheetProduct;
		open: boolean;
		refused: { message?: string; errors?: Record<string, string> } | null;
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

	const kinds = $derived(
		(
			[
				['Perdidas', product.novedades.lost],
				['Irrecuperables', product.novedades.unrecoverable],
				['Recuperables', product.novedades.recoverable]
			] as [string, number][]
		).filter(([, units]) => 0 !== units)
	);
	const last = $derived(product.approved);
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
			<span>
				{#if 0 === kinds.length}0{:else}
					{#each kinds as [label, units], index (label)}
						{index ? ' · ' : ''}{formatInteger(units)} {label.toLowerCase()}
					{/each}
				{/if}
			</span>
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
				/>
			</Field>
			<Field label="Notas (opcional)" id="{id}-note">
				<Textarea id="{id}-note" name="note" rows={2} bind:value={note} />
			</Field>
		</div>
	</form>

	<h3 class="history-title">Últimos conteos</h3>
	{#if 0 === product.history.length}
		<p class="meta">Nunca se ha contado.</p>
	{:else}
		<ul class="history">
			{#each product.history as count (count.id)}
				<li>
					<span>{formatInstantDate(count.sentAt)} · {count.counter}</span>
					<span class="history__qty">{formatInteger(count.quantity)}</span>
					<span class={['history__status', `history__status--${count.status.toLowerCase()}`]}>
						{PRODUCT_COUNT_STATUS_LABELS[count.status]}
					</span>
					{#if count.rejectionNote}
						<span class="history__reason">«{count.rejectionNote}»</span>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#snippet actions()}
		<Button type="submit" form={formId} disabled={'' === quantity.trim()}>Enviar conteo</Button>
	{/snippet}
</Popup>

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

	.history-title {
		margin: var(--space-10) 0 var(--space-3);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		text-transform: uppercase;
	}

	.history {
		padding: 0;
		margin: 0;
		list-style: none;
	}

	.history li {
		display: grid;
		grid-template-columns: 1fr auto 84px;
		gap: var(--space-2) var(--space-6);
		align-items: center;
		padding: var(--space-3) 0;
		font-size: var(--text-sm);
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.history__qty {
		font-weight: var(--weight-semibold);
		font-variant-numeric: tabular-nums;
	}

	.history__status {
		justify-self: end;
		font-size: var(--text-xs);
		font-weight: var(--weight-bold);
	}

	.history__status--approved {
		color: var(--success-fg);
	}

	.history__status--rejected {
		color: var(--error-fg);
	}

	.history__status--pending {
		color: var(--warning-fg);
	}

	.history__reason {
		grid-column: 1 / -1;
		color: var(--text-secondary);
	}
</style>
