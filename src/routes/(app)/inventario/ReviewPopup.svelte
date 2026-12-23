<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Popup from '#lib/components/Popup.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import { formatInstantDate } from '#lib/datetime.ts';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { formatInteger } from '#lib/format.ts';
	import type { CountSheetProduct } from '#lib/server/services/inventory.ts';
	import CountHistory from './CountHistory.svelte';

	interface Props {
		product: CountSheetProduct;
		open: boolean;
		refused: { message?: string; errors?: Record<string, string> } | null;
		onsubmit: SubmitFunction;
		onedit: () => void;
	}

	function toneOf(value: number): string {
		if (0 === value) {
			return 'even';
		}
		return 0 > value ? 'below' : 'above';
	}

	function signOf(value: number): string {
		if (0 === value) {
			return '±';
		}
		return 0 > value ? '−' : '+';
	}

	let { product, open = $bindable(), refused, onsubmit, onedit }: Props = $props();

	const pending = $derived(product.pending);
	const difference = $derived(pending ? pending.quantity - product.stock : 0);
	const tone = $derived(toneOf(difference));
	const sign = $derived(signOf(difference));
	const canEdit = $derived(null === product.allows.edit);
	let isRejecting = $state(false);

	const errors = createFormErrors(() => refused);
	provideFormErrors(errors);
	const id = $props.id();
	const formId = `${id}-form`;

	const snapshot = $derived(pending?.snapshot);
	const novedades = $derived(
		snapshot
			? [
					['perdidas', snapshot.lost],
					['irrecuperables', snapshot.unrecoverable],
					['recuperables', snapshot.recoverable]
				].filter(([, units]) => 0 !== units)
			: []
	);
</script>

<Popup bind:open eyebrow="Revisar conteo" title={product.name}>
	{#if pending}
		<p class="quantity">{formatInteger(pending.quantity)}</p>
		<p class={['difference', `difference--${tone}`]}>
			{sign}{formatInteger(Math.abs(difference))} frente al sistema
		</p>
		<p class="who">Contó {pending.counter} · {formatInstantDate(pending.sentAt)}</p>
		{#if pending.note}
			<p class="note">«{pending.note}»</p>
		{/if}

		<div class="compare">
			<ul class="detail-list facts">
				<li class="facts__head"><span>En el sistema ahora</span></li>
				<li><span>Cantidad</span><span>{formatInteger(product.stock)}</span></li>
			</ul>
			{#if snapshot}
				<ul class="detail-list facts">
					<li class="facts__head"><span>Al contar</span></li>
					<li><span>Cantidad</span><span>{formatInteger(snapshot.stock)}</span></li>
					<li><span>Alquilados</span><span>{formatInteger(snapshot.on_rent)}</span></li>
					<li>
						<span>Novedades</span>
						<span>
							{#if 0 === novedades.length}0{:else}
								{#each novedades as [label, units], index (label)}
									{index ? ' · ' : ''}{formatInteger(Number(units))} {label}
								{/each}
							{/if}
						</span>
					</li>
				</ul>
			{/if}
		</div>

		<form
			id={formId}
			method="POST"
			action={isRejecting ? '?/reject' : '?/approve'}
			novalidate
			use:enhance={withBannerScroll(onsubmit)}
		>
			<FormBanner message={errors.banner} />
			<input type="hidden" name="id" value={pending.id} />
			<input type="hidden" name="productId" value={product.id} />
			{#if isRejecting}
				<div class="form-stack fields">
					<Field label="Motivo del rechazo" id="{id}-note">
						<Textarea id="{id}-note" name="note" rows={2} />
					</Field>
				</div>
			{/if}
		</form>
	{/if}

	<CountHistory history={product.history} />

	{#snippet actions()}
		{#if isRejecting}
			<Button type="button" variant="secondary" onclick={() => (isRejecting = false)}>
				Cancelar
			</Button>
			<Button type="submit" form={formId}>Rechazar conteo</Button>
		{:else}
			{#if canEdit}
				<Button type="button" variant="secondary" onclick={onedit}>Editar</Button>
			{/if}
			<Button type="button" variant="secondary" onclick={() => (isRejecting = true)}>
				Rechazar
			</Button>
			<Button type="submit" form={formId}>Aprobar</Button>
		{/if}
	{/snippet}
</Popup>

<style>
	p {
		margin: 0;
	}

	.quantity {
		font-size: var(--text-display);
		font-weight: var(--weight-bold);
		font-variant-numeric: tabular-nums;
		line-height: 1.1;
	}

	.difference {
		margin-top: var(--space-2);
		font-weight: var(--weight-bold);
	}

	.difference--below {
		color: var(--error-fg);
	}

	.difference--above {
		color: var(--success-fg);
	}

	.difference--even {
		color: var(--text-secondary);
	}

	.who {
		margin-top: var(--space-4);
		font-size: var(--text-sm);
		color: var(--text-secondary);
	}

	.note {
		margin-top: var(--space-2);
		font-size: var(--text-sm);
	}

	.compare {
		margin-top: var(--space-8);
	}

	.facts > li {
		min-height: 36px;
		font-size: var(--text-sm);
	}

	.facts__head {
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		text-transform: uppercase;
	}

	.fields {
		margin-top: var(--space-8);
	}
</style>
