<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import { tick, untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Input from '#lib/components/Input.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { formatInteger } from '#lib/format.ts';
	import { INCIDENT_OUTCOME_LABELS } from '#lib/labels.ts';
	import type { CountableProduct, SuggestedProduct } from '#lib/server/services/inventory.ts';
	import ProductPicker from '../../pedidos/ProductPicker.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let picked = $state<CountableProduct>();
	let counted = $state<number>();
	let countForm = $state<HTMLFormElement>();
	let isSendOpen = $state(false);

	const fieldId = $derived(`counted-${picked?.product_id}`);
	const isTyped = $derived('number' === typeof counted);
	const items = $derived(picked ? [{ product_id: picked.product_id, counted_qty: counted }] : []);
	const pickable = $derived(
		data.products.map((product) => ({
			id: product.product_id,
			name: product.name,
			variantGroup: null,
			variantName: null,
			rentalPrice: 0
		}))
	);

	function pick({ id }: { id: number }) {
		picked = data.products.find((product) => product.product_id === id);
		counted = undefined;
		void tick().then(() => document.getElementById(`counted-${id}`)?.focus());
	}

	function systemHint(product: CountableProduct): string {
		const system = formatInteger(product.total_quantity);
		return `Sistema: ${system} · En alquiler: ${formatInteger(data.onRent[product.product_id] ?? 0)}`;
	}

	function suggestion(product: SuggestedProduct): string {
		const outcomes = (['lost', 'unrecoverable', 'recoverable'] as const)
			.filter((kind) => 0 < product[kind])
			.map(
				(kind) =>
					`${INCIDENT_OUTCOME_LABELS[kind.toUpperCase() as keyof typeof INCIDENT_OUTCOME_LABELS]} ${formatInteger(product[kind])}`
			)
			.join(', ');
		const orders = product.order_ids.map((id) => `#${id}`).join(', ');
		return `${product.name} (${outcomes} · ${1 === product.order_ids.length ? 'Pedido' : 'Pedidos'} ${orders})`;
	}

	const isShort = $derived(picked && (counted ?? picked.total_quantity) < picked.total_quantity);

	const difference = $derived.by(() => {
		const total = picked?.total_quantity ?? 0;
		const change = (counted ?? total) - total;
		if (0 === change) {
			return 'Igual al sistema';
		}
		return `Diferencia ${0 < change ? '+' : '−'}${formatInteger(Math.abs(change))}`;
	});

	function askToSend() {
		if (picked && isTyped) {
			isSendOpen = true;
			return;
		}
		countForm?.requestSubmit();
	}

	const afterSave: SubmitFunction = () => {
		return async ({ result, update }) => {
			if ('success' === result.type) {
				picked = undefined;
				counted = undefined;
			}
			await update({ reset: false });
			isSendOpen = false;
		};
	};

	const refused = $derived.by(() => {
		if (!form) {
			return null;
		}
		const whole = form.errors?.items;
		if (whole) {
			return { message: whole, errors: {} };
		}
		const byField: Record<string, string> = {};
		for (const [path, message] of Object.entries(form.errors ?? {})) {
			const product = untrack(() => picked);
			byField[product && /^items\.0\./.test(path) ? `counted-${product.product_id}` : path] =
				message;
		}
		return { message: form.message, errors: byField };
	});
	const errors = createFormErrors(() => refused);
	provideFormErrors(errors);
</script>

<svelte:head>
	<title>Nuevo conteo · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Nuevo conteo" backHref={resolve('/(app)/inventario')} />
	{/snippet}

	<UnsavedChangesGuard form="count" />

	<Notice tone="info">
		Escribe el total de la empresa: lo que hay en bodega más lo que está en alquiler.
	</Notice>

	<form
		id="count"
		method="POST"
		action="?/enviar"
		novalidate
		bind:this={countForm}
		use:enhance={withBannerScroll(afterSave)}
	>
		<FormBanner message={errors.banner} />
		<input type="hidden" name="items" value={JSON.stringify(items)} />

		<h2 class="section-title group">Sugeridos</h2>
		<p class="meta">Productos con novedades recientes.</p>
		{#if 0 === data.suggested.length}
			<p class="meta empty">No hay novedades por verificar.</p>
		{:else}
			<ul class="suggested">
				{#each data.suggested as product (product.product_id)}
					<li>{suggestion(product)}</li>
				{/each}
			</ul>
		{/if}
	</form>

	<ProductPicker
		products={pickable}
		namesOnly
		triggerLabel="Buscar producto para contar…"
		onpick={pick}
	/>

	{#if picked}
		<ul class="rows">
			<li class="row">
				<div class="row__product">
					<b class="row__name">{picked.name}</b>
					<p class="meta">{systemHint(picked)}</p>
				</div>
				<div class="row__remove">
					<IconButton
						icon="trash"
						size="lg"
						label="Quitar {picked.name}"
						onclick={() => {
							picked = undefined;
							counted = undefined;
						}}
					/>
				</div>
			</li>
		</ul>
		<div class={['row__field', isShort && 'row__field--short']}>
			<Field
				label="Contado"
				id={fieldId}
				hint={isTyped ? difference : undefined}
				error={errors.of(fieldId)}
			>
				<Input
					id={fieldId}
					type="number"
					inputmode="numeric"
					min="0"
					step="1"
					autocomplete="off"
					aria-invalid={undefined !== errors.of(fieldId)}
					bind:value={counted}
				/>
			</Field>
		</div>
	{/if}

	<div class="screen__action">
		<Button type="button" onclick={askToSend}>Enviar para aprobación</Button>
	</div>
</Screen>

<Modal
	bind:open={isSendOpen}
	title="Enviar conteo"
	body="Se envía el conteo de este producto para aprobación. El inventario no cambia hasta que un Gerente o Administrador lo apruebe."
>
	<p>Después de enviarlo no se puede editar ni retirar.</p>
	{#snippet actions()}
		<Button type="button" variant="secondary" onclick={() => (isSendOpen = false)}>Volver</Button>
		<Button type="submit" form="count" size="md">Enviar conteo</Button>
	{/snippet}
</Modal>

<style>
	p {
		margin: 0;
	}

	.group {
		margin-top: var(--space-9);
	}

	.empty {
		padding: var(--space-5) 0;
		border-top: var(--border-w-strong) solid var(--border-strong);
	}

	.rows {
		padding: 0;
		margin: 0 0 var(--space-6);
		list-style: none;
		border-top: var(--border-w-strong) solid var(--border-strong);
	}

	.suggested {
		padding: 0 0 0 var(--space-7);
		margin: var(--space-3) 0 0;
	}

	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) var(--tap-min);
		gap: var(--space-5);
		align-items: center;
		padding: var(--space-5) 0;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.row__product {
		min-width: 0;
		padding-top: var(--space-2);
	}

	.row__name {
		font-size: var(--text-base);
		line-height: 1.3;
	}

	.row__field :global(.input) {
		min-height: var(--tap-min);
		font-weight: var(--weight-semibold);
		text-align: right;
	}

	.row__field :global(.field__hint) {
		text-align: right;
	}

	.row__field--short :global(.field__hint) {
		font-weight: var(--weight-semibold);
		color: var(--error-fg);
	}
</style>
