<script lang="ts">
	import type { SubmitFunction } from '@sveltejs/kit';
	import { tick, untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Input from '#lib/components/Input.svelte';
	import SearchInput from '#lib/components/SearchInput.svelte';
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
	import { formatInteger, matchesEveryWord } from '#lib/format.ts';
	import type { CountableProduct, SuggestedProduct } from '#lib/server/services/inventory.ts';
	import { moveThroughResults } from '../../pedidos/order-form';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let added = $state<CountableProduct[]>([]);
	let counted = $state<Record<number, number | undefined>>({});
	let query = $state('');
	let countForm = $state<HTMLFormElement>();
	let isSendOpen = $state(false);
	let resultList = $state<HTMLElement>();

	const SEARCH_ID = 'product-search';

	const onScreen = $derived([...data.suggested, ...added]);
	const typed = $derived(onScreen.filter((product) => isTyped(product.product_id)));
	const items = $derived(
		typed.map((product) => ({
			product_id: product.product_id,
			counted_qty: counted[product.product_id]
		}))
	);
	const productCount = $derived(`${typed.length} ${1 === typed.length ? 'producto' : 'productos'}`);
	const sendBody = $derived(
		`Se ${1 === typed.length ? 'envía' : 'envían'} ${productCount} para aprobación. El inventario no cambia hasta que un Gerente o Administrador lo apruebe.`
	);

	const found = $derived.by(() => {
		const shown = new Set(onScreen.map((product) => product.product_id));
		return data.products.filter(
			(product) => !shown.has(product.product_id) && matchesEveryWord(product.name, query)
		);
	});

	function isTyped(productId: number): boolean {
		return 'number' === typeof counted[productId];
	}

	function add(product: CountableProduct) {
		added.push(product);
		query = '';
	}

	function resultButtons(): Iterable<HTMLElement> {
		return resultList?.querySelectorAll<HTMLElement>('.result') ?? [];
	}

	function keyInSearch(event: KeyboardEvent) {
		if ('Enter' !== event.key) {
			moveThroughResults(event, event.currentTarget as HTMLElement, resultButtons());
			return;
		}
		event.preventDefault();
		if (found.length) {
			addAndFocus(found[0]);
		}
	}

	function keyInResults(event: KeyboardEvent, product: CountableProduct) {
		if ('Enter' === event.key) {
			event.preventDefault();
			addAndFocus(product);
			return;
		}
		moveThroughResults(event, document.getElementById(SEARCH_ID), resultButtons());
	}

	async function addAndFocus(product: CountableProduct) {
		add(product);
		await tick();
		document.getElementById(`counted-${product.product_id}`)?.focus();
	}

	function focusSearch(event: KeyboardEvent) {
		if (event.ctrlKey && 'k' === event.key.toLowerCase()) {
			event.preventDefault();
			document.getElementById(SEARCH_ID)?.focus();
		}
	}

	function remove(index: number) {
		delete counted[added[index].product_id];
		added.splice(index, 1);
	}

	function systemHint(product: CountableProduct): string {
		const system = formatInteger(product.total_quantity);
		return `Sistema: ${system} · En alquiler: ${formatInteger(data.onRent[product.product_id] ?? 0)}`;
	}

	function reason({ recoverable, order_ids: orderIds }: SuggestedProduct): string {
		const units = `${formatInteger(recoverable)} ${1 === recoverable ? 'recuperable' : 'recuperables'}`;
		const orders = orderIds.map((id) => `#${id}`).join(', ');
		return `${units} · ${1 === orderIds.length ? 'Pedido' : 'Pedidos'} ${orders}`;
	}

	function isShort(product: CountableProduct): boolean {
		return (counted[product.product_id] ?? product.total_quantity) < product.total_quantity;
	}

	function difference(product: CountableProduct): string {
		const total = product.total_quantity;
		const change = (counted[product.product_id] ?? total) - total;
		if (0 === change) {
			return 'Igual al sistema';
		}
		return `Diferencia ${0 < change ? '+' : '−'}${formatInteger(Math.abs(change))}`;
	}

	function isReadyToAsk(): boolean {
		if (0 === typed.length) {
			countForm?.requestSubmit();
			return false;
		}
		return true;
	}

	function askToSend() {
		isSendOpen = isReadyToAsk();
	}

	const afterSave: SubmitFunction = () => {
		return async ({ result, update }) => {
			if ('success' === result.type) {
				added = [];
				counted = {};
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
			const row = /^items\.(\d+)\./.exec(path);
			const product = row ? untrack(() => typed)[Number(row[1])] : undefined;
			byField[product ? `counted-${product.product_id}` : path] = message;
		}
		return { message: form.message, errors: byField };
	});
	const errors = createFormErrors(() => refused);
	provideFormErrors(errors);
</script>

<svelte:window onkeydown={focusSearch} />

<svelte:head>
	<title>Nuevo conteo · Banquetes Consuelo C</title>
</svelte:head>

{#snippet row(product: CountableProduct, detail: string | null, index: number | null)}
	{@const fieldId = `counted-${product.product_id}`}
	<li class="row">
		<div class="row__product">
			<b class="row__name">{product.name}</b>
			{#if detail}
				<p class="meta row__reason">{detail}</p>
			{/if}
			<p class="meta">{systemHint(product)}</p>
		</div>
		<div class={['row__field', isShort(product) && 'row__field--short']}>
			<Field
				label="Contado"
				id={fieldId}
				hint={isTyped(product.product_id) ? difference(product) : undefined}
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
					bind:value={counted[product.product_id]}
				/>
			</Field>
		</div>
		{#if null !== index}
			<div class="row__remove">
				<IconButton
					icon="trash"
					size="lg"
					label="Quitar {product.name}"
					onclick={() => remove(index)}
				/>
			</div>
		{/if}
	</li>
{/snippet}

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
		{#if 0 === data.suggested.length}
			<p class="meta empty">No hay novedades recuperables por verificar.</p>
		{:else}
			<ul class="rows">
				{#each data.suggested as product (product.product_id)}
					{@render row(product, reason(product), null)}
				{/each}
			</ul>
		{/if}

		<h2 class="section-title group">Otros productos</h2>
		{#if added.length}
			<ul class="rows">
				{#each added as product, index (product.product_id)}
					{@render row(product, null, index)}
				{/each}
			</ul>
		{/if}
	</form>

	<label class="search">
		<Icon name="search" />
		<SearchInput
			id={SEARCH_ID}
			autocomplete="off"
			placeholder="Buscar otro producto"
			aria-label="Buscar otro producto"
			aria-keyshortcuts="Control+K"
			bind:value={query}
			onkeydown={keyInSearch}
		/>
	</label>
	{#if '' !== query.trim()}
		<div class="results">
			<p class="meta results__count">
				{found.length}
				{1 === found.length ? 'resultado' : 'resultados'}
			</p>
			<div class="results__list" bind:this={resultList}>
				{#each found as product (product.product_id)}
					<button
						class="result"
						type="button"
						onclick={() => add(product)}
						onkeydown={(event) => keyInResults(event, product)}
					>
						<span class="result__text">
							<span>{product.name}</span>
							<span class="meta">{systemHint(product)}</span>
						</span>
						<Icon name="plus" />
					</button>
				{:else}
					<p class="meta results__none">Ningún producto activo coincide.</p>
				{/each}
			</div>
		</div>
	{/if}

	<p class="note send-note">
		{0 === typed.length
			? 'Escribe lo contado en al menos un producto.'
			: `Se ${1 === typed.length ? 'envía' : 'envían'} ${productCount}.`}
		Los que dejes en blanco no se cuentan.
	</p>

	<div class="screen__action">
		<Button type="button" onclick={askToSend}>Enviar para aprobación</Button>
	</div>
</Screen>

<Modal bind:open={isSendOpen} title="Enviar conteo" body={sendBody}>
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

	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 104px;
		gap: var(--space-5);
		align-items: start;
		padding: var(--space-5) 0;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.row:has(.row__remove) {
		grid-template-columns: minmax(0, 1fr) 104px var(--tap-min);
	}

	.row__product {
		min-width: 0;
		padding-top: var(--space-2);
	}

	.row__name {
		font-size: var(--text-base);
		line-height: 1.3;
	}

	.row__reason {
		margin-top: var(--space-1);
		color: var(--text-body);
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

	.row__remove {
		padding-top: var(--space-9);
	}

	.search {
		position: relative;
		display: block;
	}

	.search > :global(.icon) {
		position: absolute;
		top: 50%;
		left: var(--input-icon-inset);
		z-index: 1;
		color: var(--text-disabled);
		pointer-events: none;
		translate: 0 -50%;
	}

	.search :global(.input) {
		min-height: var(--tap-min);
		padding-left: var(--input-icon-pad);
	}

	.results {
		margin-top: var(--space-4);
		overflow: hidden;
		border: var(--border-w-strong) solid var(--border-strong);
		border-radius: var(--radius-card);
	}

	.results__count,
	.results__none {
		padding: var(--space-4) var(--space-7);
	}

	.results__count {
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.results__list {
		max-height: 288px;
		overflow: auto;
	}

	.result {
		box-sizing: border-box;
		display: flex;
		gap: var(--space-6);
		align-items: center;
		width: 100%;
		min-height: var(--tap-min);
		padding: var(--space-4) var(--space-7);
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
		background: var(--surface-card);
		border: 0;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.result__text {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
		font-size: var(--text-base);
	}

	.send-note {
		margin-top: var(--space-8);
	}
</style>
