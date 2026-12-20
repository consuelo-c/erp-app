<script lang="ts" module>
	import type { CatalogProduct } from '#lib/server/services/products.ts';

	type Pickable = Pick<
		CatalogProduct,
		'id' | 'name' | 'variantGroup' | 'variantName' | 'rentalPrice'
	>;
</script>

<script lang="ts" generics="T extends Pickable">
	import Icon from '#lib/components/Icon.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import SearchInput from '#lib/components/SearchInput.svelte';
	import { formatPesos, matchesEveryWord } from '#lib/format.ts';
	import { isOtherProductQuery, moveThroughResults, OTHER_PRODUCT } from './order-form';

	interface Props {
		products: T[];
		availabilityText?: ((productId: number) => string) | undefined;
		namesOnly?: boolean;
		triggerLabel?: string;
		error?: string;
		query?: string;
		onpick: (product: T) => void;
		onpickother?: () => void;
	}

	let {
		products,
		availabilityText,
		namesOnly = false,
		triggerLabel = 'Buscar producto para agregar…',
		error,
		query = $bindable(''),
		onpick,
		onpickother
	}: Props = $props();

	const DIALOG_SEARCH_ID = 'product-search-dialog';

	const isSearching = $derived('' !== query.trim());
	const found = $derived(
		products.filter((product) =>
			matchesEveryWord([product.name, product.variantGroup, product.variantName].join(' '), query)
		)
	);
	const offersOtherProduct = $derived(!namesOnly && matchesEveryWord(OTHER_PRODUCT, query));
	const isOtherProductFirst = $derived(offersOtherProduct && isOtherProductQuery(query));
	const isOtherProductLast = $derived(offersOtherProduct && !isOtherProductFirst);
	const resultCount = $derived(found.length + (offersOtherProduct ? 1 : 0));

	let dialog: HTMLDialogElement | undefined = $state();

	function choose(product: T) {
		dialog?.close();
		onpick(product);
	}

	function chooseOther() {
		dialog?.close();
		onpickother?.();
	}

	function resultButtons(searchId: string): Iterable<HTMLElement> {
		const list = document.getElementById(searchId)?.closest('.search-area');
		return list?.querySelectorAll<HTMLElement>('.result') ?? [];
	}

	function keyInSearch(event: KeyboardEvent) {
		const search = event.currentTarget as HTMLElement;
		if ('Enter' !== event.key) {
			moveThroughResults(event, search, resultButtons(search.id));
			return;
		}
		event.preventDefault();
		if (isOtherProductFirst) {
			chooseOther();
		} else if (found.length) {
			choose(found[0]);
		} else if (offersOtherProduct) {
			chooseOther();
		}
	}

	function keyInResults(event: KeyboardEvent, pick: () => void) {
		if ('Enter' === event.key) {
			event.preventDefault();
			pick();
			return;
		}
		moveThroughResults(
			event,
			document.getElementById(DIALOG_SEARCH_ID),
			resultButtons(DIALOG_SEARCH_ID)
		);
	}

	function openDialog() {
		dialog?.showModal();
		document.getElementById(DIALOG_SEARCH_ID)?.focus();
	}

	function focusSearch(event: KeyboardEvent) {
		if (!event.ctrlKey || 'k' !== event.key.toLowerCase()) {
			return;
		}
		event.preventDefault();
		openDialog();
	}

	function followViewport(node: HTMLDialogElement) {
		const viewport = window.visualViewport;
		if (!viewport) {
			return;
		}
		const fit = () => {
			node.style.setProperty('--vv-height', `${viewport.height}px`);
			node.style.setProperty('--vv-top', `${viewport.offsetTop}px`);
		};
		fit();
		viewport.addEventListener('resize', fit);
		viewport.addEventListener('scroll', fit);
		return () => {
			viewport.removeEventListener('resize', fit);
			viewport.removeEventListener('scroll', fit);
		};
	}
</script>

<svelte:window onkeydown={focusSearch} />

{#snippet otherProduct()}
	<button
		class="result"
		type="button"
		onclick={chooseOther}
		onkeydown={(event) => keyInResults(event, chooseOther)}
	>
		<span class="result__text">
			<span>{OTHER_PRODUCT}</span>
			<span class="meta">Se vende: nombre y precio a mano</span>
		</span>
		<Icon name="plus" />
	</button>
{/snippet}

{#snippet results()}
	{#if isOtherProductFirst}
		{@render otherProduct()}
	{/if}
	{#each found as product (product.id)}
		<button
			class="result"
			type="button"
			onclick={() => choose(product)}
			onkeydown={(event) => keyInResults(event, () => choose(product))}
		>
			<span class="result__text">
				<span>{product.name}</span>
				{#if !namesOnly && availabilityText}
					<span class="meta">{availabilityText(product.id)}</span>
				{/if}
			</span>
			{#if !namesOnly}
				<span class="result__price">{formatPesos(product.rentalPrice)}</span>
			{/if}
			<Icon name="plus" />
		</button>
	{/each}
	{#if isOtherProductLast}
		{@render otherProduct()}
	{/if}
{/snippet}

{#snippet count()}
	<p class="meta results__count">
		{resultCount}
		{1 === resultCount ? 'resultado' : 'resultados'}
	</p>
{/snippet}

<div>
	<button
		class="search search--trigger"
		type="button"
		aria-keyshortcuts="Control+K"
		aria-describedby="product-search-hint"
		data-invalid={undefined !== error}
		onclick={openDialog}
	>
		<Icon name="search" />
		<span>{triggerLabel}</span>
	</button>
	{#if error}
		<p class="picker__error" role="alert">{error}</p>
	{/if}
	<p class="meta search__hint hint" id="product-search-hint">
		Ctrl+K abre esta búsqueda desde cualquier campo.
	</p>
</div>

<dialog
	class="picker search-area"
	{@attach followViewport}
	aria-label="Buscar producto"
	bind:this={dialog}
	onclose={() => (query = '')}
	onclick={(event) => event.target === event.currentTarget && dialog?.close()}
>
	<div class="picker__head">
		<label class="search picker__search">
			<Icon name="search" />
			<SearchInput
				id={DIALOG_SEARCH_ID}
				placeholder="Buscar producto…"
				aria-label="Buscar producto"
				bind:value={query}
				onkeydown={keyInSearch}
			/>
		</label>
		<IconButton icon="close" label="Cerrar" onclick={() => dialog?.close()} />
	</div>
	{#if isSearching}
		{@render count()}
		<div class="picker__list">{@render results()}</div>
	{:else}
		<p class="meta results__count">{products.length} productos en el catálogo</p>
	{/if}
</dialog>

<style>
	p {
		margin: 0;
	}

	.search {
		position: relative;
		display: block;
		margin-bottom: var(--space-3);
	}

	.search__hint {
		margin-bottom: var(--space-5);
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
		padding-left: var(--input-icon-pad);
	}

	.results__count {
		padding: var(--space-4) var(--space-7);
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.search--trigger {
		box-sizing: border-box;
		display: flex;
		gap: var(--space-5);
		align-items: center;
		justify-content: center;
		width: 100%;
		min-height: 56px;
		padding: 0 var(--space-7);
		margin: var(--space-6) 0;
		font: var(--type-input);
		font-weight: var(--weight-semibold);
		color: var(--text-body);
		cursor: pointer;
		background: var(--surface-card);
		border: var(--border-w) solid var(--action-secondary-border);
		border-radius: var(--radius-card);
	}

	.search--trigger :global(.icon) {
		position: static;
		color: inherit;
		translate: none;
	}

	.picker__error {
		margin-bottom: var(--space-5);
		font-size: var(--text-label);
		font-weight: var(--weight-semibold);
		color: var(--error-fg);
	}

	.search--trigger[data-invalid='true'] {
		border-color: var(--error-fg);
	}

	.hint {
		display: none;
	}

	.picker {
		box-sizing: border-box;
		display: none;
		flex-direction: column;
		width: min(640px, calc(100% - 64px));
		height: min(640px, 80dvh);
		padding: 0;
		margin: auto;
		overflow: hidden;
		color: var(--text-body);
		background: var(--surface-card);
		border: var(--border-w-strong) solid var(--border-strong);
		border-radius: var(--radius-dialog);
		box-shadow: var(--shadow-dialog);
	}

	.picker[open] {
		display: flex;
	}

	.picker::backdrop {
		background: var(--scrim);
	}

	.picker__head {
		display: flex;
		gap: var(--space-5);
		align-items: center;
		padding: var(--space-7);
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.picker__search {
		flex: 1;
		margin: 0;
	}

	.picker__list {
		flex: 1;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
	}

	.result {
		box-sizing: border-box;
		display: flex;
		gap: var(--space-6);
		align-items: center;
		width: 100%;
		min-height: 56px;
		padding: var(--space-4) var(--space-7);
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
		background: var(--surface-card);
		border: 0;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.result:hover,
	.result:focus-visible {
		background: var(--surface-highlight);
	}

	.result__text {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
		font-size: var(--text-base);
	}

	.result__price {
		font-size: var(--text-base);
		font-weight: var(--weight-semibold);
	}

	@media (hover: hover) {
		.search--trigger:hover {
			background: var(--surface-subtle);
		}
	}

	@container (width < 1024px) {
		.picker {
			inset: var(--vv-top, 0) 0 auto;
			width: calc(100% - 12px);
			max-width: none;
			height: calc(var(--vv-height, 100dvh) - 12px);
			max-height: none;
			margin: 6px auto;
		}
	}

	@container (width >= 1024px) {
		.search--trigger {
			width: 50%;
			margin-inline: auto;
		}

		.hint {
			display: block;
			text-align: center;
		}
	}
</style>
