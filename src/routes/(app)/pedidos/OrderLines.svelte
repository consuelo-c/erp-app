<script lang="ts">
	// PROTOTYPE (#1097), throwaway: never merge. The phone's product selector in three variants.
	import { tick, untrack } from 'svelte';
	import { prototype } from './selector-variant.svelte';
	import { useErrorClearing } from '$lib/form-errors.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import IconButton from '$lib/components/IconButton.svelte';
	import Input from '$lib/components/Input.svelte';
	import SearchInput from '$lib/components/SearchInput.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import { formatPesos, matchesEveryWord } from '$lib/format';
	import { parseQuantity } from '$lib/payroll';
	import { isOtherProduct, rentedLines } from '$lib/orders';
	import { addOtherProduct, toFormLine, type FormLine } from '$lib/priced-draft';
	import type { OrderDetail } from '$lib/server/services/orders';
	import type { OrderItem } from '$lib/server/services/priced-documents';
	import type { CatalogProduct } from '$lib/server/services/products';
	import { isOtherProductQuery, moveThroughResults, OTHER_PRODUCT } from './order-form';

	interface Props {
		lines: FormLine[];
		products: CatalogProduct[];
		availability?: Map<number, number> | null;
		rangeLabel?: string;
		datesHint?: string;
		field?: 'order_items' | 'quote_items';
		rentalDays: number;
		lineTotals: number[];
		errorOf: (path: string) => string | undefined;
		original?: Pick<OrderDetail, 'id' | 'items'> | null;
	}

	let {
		lines = $bindable(),
		products,
		availability,
		rangeLabel = '',
		datesHint = '',
		rentalDays,
		lineTotals,
		errorOf,
		original = null,
		field = 'order_items'
	}: Props = $props();

	const clear = useErrorClearing();
	let lineCount = untrack(() => lines.length);

	$effect(() => {
		if (lines.length !== lineCount) {
			lineCount = lines.length;
			untrack(() => clear(errorOf(field)));
		}
	});

	const showsAvailability = $derived(undefined !== availability);
	const subtotal = $derived(lineTotals.reduce((sum, total) => sum + total, 0));

	const DIALOG_SEARCH_ID = 'product-search-dialog';

	let query = $state('');

	const isSearching = $derived('' !== query.trim());
	const found = $derived(
		products.filter((product) =>
			matchesEveryWord([product.name, product.variantGroup, product.variantName].join(' '), query)
		)
	);
	const offersOtherProduct = $derived(matchesEveryWord(OTHER_PRODUCT, query));
	const isOtherProductFirst = $derived(offersOtherProduct && isOtherProductQuery(query));
	const isOtherProductLast = $derived(offersOtherProduct && !isOtherProductFirst);
	const resultCount = $derived(found.length + (offersOtherProduct ? 1 : 0));

	function isOther(line: FormLine): boolean {
		return isOtherProduct({ product_id: line.productId });
	}

	const countLabel = $derived(`${lines.length} ${1 === lines.length ? 'línea' : 'líneas'}`);
	const totalLabel = $derived(
		0 === rentalDays ? 'Total' : `Total (${rentalDays} ${1 === rentalDays ? 'día' : 'días'})`
	);

	function totalQuantityOf(productId: number): number | undefined {
		return products.find((product) => productId === product.id)?.totalQuantity;
	}

	function availableOf(productId: number): number | undefined {
		return availability?.get(productId);
	}

	function availabilityText(productId: number): string {
		const available = availableOf(productId);
		if (undefined === available) {
			return datesHint;
		}
		const total = totalQuantityOf(productId);
		return `Disponible ${rangeLabel}: ${available}${undefined === total ? '' : ` de ${total}`}`;
	}

	function showsAvailabilityOf(line: FormLine): boolean {
		return showsAvailability && !isOther(line);
	}

	function isOver(line: FormLine): boolean {
		const available = availableOf(line.productId);
		return undefined !== available && parseQuantity(line.qty) > available;
	}

	function add(product: CatalogProduct) {
		if (!lines.some((line) => product.id === line.productId)) {
			const unitPrice = formatPesos(product.rentalPrice);
			lines.push({
				productId: product.id,
				name: product.name,
				listPrice: product.rentalPrice,
				qty: '1',
				unitPrice
			});
		}
		query = '';
	}

	const LINE_FIELDS = ['name', 'qty', 'unit_price', 'product_id'];

	function isNoted(line: FormLine, index: number): boolean {
		return isOver(line) || LINE_FIELDS.some((key) => errorOf(`${field}.${index}.${key}`));
	}

	function remove(productId: number) {
		lines = lines.filter((line) => productId !== line.productId);
	}

	function isPicked(item: OrderItem): boolean {
		return lines.some((line) => item.product_id === line.productId);
	}

	function toggle(item: OrderItem) {
		if (isPicked(item)) {
			remove(item.product_id);
		} else {
			lines.push(toFormLine(item));
		}
	}

	function maxNote(productId: number): string {
		const item = original?.items.find((each) => productId === each.product_id);
		return item
			? `Máximo ${item.qty}, lo que tiene el pedido #${original?.id}. Con su precio.`
			: '';
	}

	let dialog: HTMLDialogElement | undefined = $state();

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
			pickOtherProduct();
		} else if (found.length) {
			pick(found[0]);
		} else if (offersOtherProduct) {
			pickOtherProduct();
		}
	}

	function keyInResults(event: KeyboardEvent, choose: () => void) {
		if ('Enter' === event.key) {
			event.preventDefault();
			choose();
			return;
		}
		moveThroughResults(
			event,
			document.getElementById(DIALOG_SEARCH_ID),
			resultButtons(DIALOG_SEARCH_ID)
		);
	}

	// The browser owns each line's open state; code only opens the line just picked,
	// so the `lineas` group closes the previous one.
	function openLineOf(inputs: NodeListOf<HTMLInputElement>) {
		for (const input of inputs) {
			const details = input.closest('details');
			if (details) {
				details.open = true;
			}
		}
	}

	async function pick(product: CatalogProduct) {
		dialog?.close();
		add(product);
		await tick();
		const inputs = document.querySelectorAll<HTMLInputElement>(`[data-qty="${product.id}"]`);
		openLineOf(inputs);
		const shown = [...inputs].find((input) => null !== input.offsetParent);
		shown?.focus();
		shown?.select();
	}

	async function pickOtherProduct() {
		dialog?.close();
		lines = addOtherProduct(lines);
		const added = lines[lines.length - 1].productId;
		query = '';
		await tick();
		const inputs = document.querySelectorAll<HTMLInputElement>(`[data-name="${added}"]`);
		openLineOf(inputs);
		[...inputs].find((input) => null !== input.offsetParent)?.focus();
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

	const FAKE_KEYBOARD = 300;

	// The keyboard only shrinks the visual viewport, so the popup copies its height and offset.
	function followViewport(node: HTMLDialogElement) {
		const viewport = window.visualViewport;
		const keyboard = prototype.fakeKeyboard ? FAKE_KEYBOARD : 0;
		const fit = () => {
			node.style.setProperty(
				'--vv-height',
				`${(viewport?.height ?? window.innerHeight) - keyboard}px`
			);
			node.style.setProperty('--vv-top', `${viewport?.offsetTop ?? 0}px`);
		};
		fit();
		viewport?.addEventListener('resize', fit);
		viewport?.addEventListener('scroll', fit);
		return () => {
			viewport?.removeEventListener('resize', fit);
			viewport?.removeEventListener('scroll', fit);
		};
	}
</script>

<svelte:window onkeydown={focusSearch} />

{#snippet overNotice(line: FormLine)}
	<Notice tone="warning">
		⚠ {line.name} — Disponible: {availableOf(line.productId)} — supera el inventario. Puedes continuar
		igual.
	</Notice>
{/snippet}

<div class="lines__head">
	<h2 class="section-title">Productos</h2>
	<span class="meta">{countLabel}</span>
</div>

{#if errorOf(field)}
	<p class="field-error">{errorOf(field)}</p>
{/if}

{#if original}
	<fieldset class="picks">
		<legend class="picks__legend">Líneas del pedido #{original.id}</legend>
		{#each rentedLines(original.items) as item (item.product_id)}
			<label class="pick">
				<input type="checkbox" checked={isPicked(item)} onchange={() => toggle(item)} />
				<span class="pick__name">{item.name}</span>
				<span class="meta">hasta {item.qty}</span>
			</label>
		{/each}
	</fieldset>
{/if}

<div class="phone-only">
	{#each lines as line, index (line.productId)}
		<details class="order-line" name="lineas">
			<summary>
				<span>{line.qty} × {line.name || OTHER_PRODUCT}</span>
				<span class="order-line__total">
					{#if isOver(line)}<span class="over">⚠</span>{/if}
					{formatPesos(lineTotals[index])}
				</span>
			</summary>
			<div class="order-line__body">
				{#if isOver(line)}
					<div class="order-line__notice">{@render overNotice(line)}</div>
				{/if}
				{#if isOther(line)}
					<div class="field">
						<label class="field__label" for="line-{line.productId}-name">Nombre</label>
						<Input
							id="line-{line.productId}-name"
							data-name={line.productId}
							aria-invalid={undefined !== errorOf(`${field}.${index}.name`)}
							oninput={() => clear(errorOf(`${field}.${index}.name`))}
							bind:value={line.name}
						/>
					</div>
				{/if}
				<div class="field-row">
					<div class="field">
						<label class="field__label" for="line-{line.productId}-qty">Cantidad</label>
						<Input
							id="line-{line.productId}-qty"
							data-qty={line.productId}
							inputmode="numeric"
							aria-invalid={undefined !== errorOf(`${field}.${index}.qty`)}
							oninput={() => clear(errorOf(`${field}.${index}.qty`))}
							bind:value={line.qty}
						/>
					</div>
					<div class="field">
						<label class="field__label" for="line-{line.productId}-price">Precio a cobrar</label>
						<Input
							id="line-{line.productId}-price"
							inputmode="numeric"
							aria-invalid={undefined !== errorOf(`${field}.${index}.unit_price`)}
							oninput={() => clear(errorOf(`${field}.${index}.unit_price`))}
							bind:value={line.unitPrice}
						/>
					</div>
				</div>
				{#each LINE_FIELDS as key (key)}
					{#if errorOf(`${field}.${index}.${key}`)}
						<p class="field-error">{errorOf(`${field}.${index}.${key}`)}</p>
					{/if}
				{/each}
				{#if original}
					<p class="field__hint">{maxNote(line.productId)}</p>
				{/if}
				<div class="order-line__foot">
					<span class="meta">
						{#if isOther(line)}
							Se cobra una vez · Total {formatPesos(lineTotals[index])}
						{:else}
							Lista {formatPesos(line.listPrice)} · {totalLabel}
							{formatPesos(lineTotals[index])}
						{/if}
					</span>
					<IconButton
						icon="trash"
						label="Quitar {line.name}"
						onclick={() => remove(line.productId)}
					/>
				</div>
				{#if showsAvailabilityOf(line)}
					<p class="meta">{availabilityText(line.productId)}</p>
				{/if}
			</div>
		</details>
	{/each}
</div>

{#if lines.length}
	<table class="table desktop-only">
		<thead>
			<tr>
				<th>Producto</th>
				<th class="num col-qty">Cant.</th>
				<th class="num">Lista</th>
				<th class="num col-price">A cobrar</th>
				<th class="num">{totalLabel}</th>
				<th class="col-remove"><span class="visually-hidden">Quitar</span></th>
			</tr>
		</thead>
		<tbody>
			{#each lines as line, index (line.productId)}
				<tr class={{ 'row--noted': isNoted(line, index) }}>
					<td>
						{#if isOther(line)}
							<Input
								data-name={line.productId}
								placeholder={OTHER_PRODUCT}
								aria-label="Nombre del producto"
								aria-invalid={undefined !== errorOf(`${field}.${index}.name`)}
								oninput={() => clear(errorOf(`${field}.${index}.name`))}
								bind:value={line.name}
							/>
							<span class="meta">Se cobra una vez</span>
						{:else}
							{line.name}
						{/if}
						{#if showsAvailabilityOf(line)}
							<span class="meta">{availabilityText(line.productId)}</span>
						{/if}
						{#if original}<span class="meta">{maxNote(line.productId)}</span>{/if}
					</td>
					<td class="num">
						<Input
							data-qty={line.productId}
							inputmode="numeric"
							aria-label="Cantidad de {line.name}"
							aria-invalid={undefined !== errorOf(`${field}.${index}.qty`)}
							oninput={() => clear(errorOf(`${field}.${index}.qty`))}
							bind:value={line.qty}
						/>
					</td>
					<td class="num">{isOther(line) ? '—' : formatPesos(line.listPrice)}</td>
					<td class="num">
						<Input
							inputmode="numeric"
							aria-label="Precio a cobrar de {line.name}"
							aria-invalid={undefined !== errorOf(`${field}.${index}.unit_price`)}
							oninput={() => clear(errorOf(`${field}.${index}.unit_price`))}
							bind:value={line.unitPrice}
						/>
					</td>
					<td class="num"><b>{formatPesos(lineTotals[index])}</b></td>
					<td class="num">
						<IconButton
							icon="trash"
							label="Quitar {line.name}"
							onclick={() => remove(line.productId)}
						/>
					</td>
				</tr>
				{#if isNoted(line, index)}
					<tr>
						<td colspan="6" class="row__note">
							{#if isOver(line)}{@render overNotice(line)}{/if}
							{#each LINE_FIELDS as key (key)}
								{#if errorOf(`${field}.${index}.${key}`)}
									<p class="field-error">{errorOf(`${field}.${index}.${key}`)}</p>
								{/if}
							{/each}
						</td>
					</tr>
				{/if}
			{/each}
		</tbody>
	</table>
{/if}

<div class="subtotal">
	<span>Subtotal</span><span>{formatPesos(subtotal)}</span>
</div>

{#snippet otherProduct()}
	<button
		class="result"
		type="button"
		onclick={pickOtherProduct}
		onkeydown={(event) => keyInResults(event, pickOtherProduct)}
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
			onclick={() => pick(product)}
			onkeydown={(event) => keyInResults(event, () => pick(product))}
		>
			<span class="result__text">
				<span>{product.name}</span>
				{#if showsAvailability}
					<span class="meta">{availabilityText(product.id)}</span>
				{/if}
			</span>
			<span class="result__price">{formatPesos(product.rentalPrice)}</span>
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

{#if !original}
	<div>
		<button
			class="search search--trigger trigger--{prototype.variant.toLowerCase()}"
			type="button"
			aria-keyshortcuts="Control+K"
			aria-describedby="product-search-hint"
			onclick={openDialog}
		>
			<Icon name="search" />
			<span>Buscar producto para agregar…</span>
		</button>
		<p class="meta search__hint desktop-only" id="product-search-hint">
			Ctrl+K abre esta búsqueda desde cualquier campo.
		</p>
	</div>

	<dialog
		class="picker search-area picker--{prototype.variant.toLowerCase()}"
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
		{#if prototype.fakeKeyboard}<div class="fake-keyboard">teclado simulado</div>{/if}
	</dialog>
{/if}

<style>
	p {
		margin: 0;
	}

	.lines__head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		margin-bottom: var(--space-5);
	}

	.lines__head .section-title {
		margin: 0;
	}

	.subtotal {
		display: flex;
		gap: var(--space-5);
		align-items: center;
		justify-content: space-between;
		font-size: var(--text-base);
		line-height: var(--leading-loose);
		color: var(--text-secondary);
	}

	.subtotal > :last-child {
		font-weight: var(--weight-semibold);
		color: var(--text-body);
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
		width: 100%;
		min-height: 48px;
		padding: 0 var(--space-7);
		font: var(--type-input);
		color: var(--text-disabled);
		text-align: left;
		cursor: text;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-input);
	}

	.search--trigger :global(.icon) {
		position: static;
		translate: none;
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

	.picks {
		min-width: 0;
		padding: 0;
		margin: 0 0 var(--space-7);
		border: 0;
	}

	.picks__legend {
		padding: 0;
		margin-bottom: var(--space-3);
		font: var(--type-label);
		color: var(--text-secondary);
	}

	.pick {
		display: flex;
		gap: var(--space-6);
		align-items: center;
		min-height: 48px;
		cursor: pointer;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.pick:first-of-type {
		border-top: var(--border-w-strong) solid var(--border-strong);
	}

	.pick input {
		flex: none;
		width: 20px;
		height: 20px;
		margin: 0;
		accent-color: var(--neutral-800);
	}

	.pick__name {
		flex: 1;
		font-size: var(--text-base);
	}

	.field__hint {
		margin: 0 0 var(--space-4);
		font-size: var(--text-label);
		font-style: italic;
		color: var(--text-secondary);
	}

	.field-error {
		margin: var(--space-3) 0;
		font-size: var(--text-xs);
		color: var(--error-fg);
	}

	.order-line {
		margin: 0 0 var(--space-5);
		overflow: hidden;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-card);
	}

	.order-line[open] {
		border-color: var(--border-strong);
	}

	.order-line > summary {
		display: flex;
		gap: var(--space-5);
		align-items: center;
		justify-content: space-between;
		padding: var(--space-7) var(--space-8);
		font-size: var(--text-base);
		cursor: pointer;
		list-style: none;
	}

	.order-line > summary::-webkit-details-marker {
		display: none;
	}

	.order-line__total {
		display: flex;
		flex: none;
		gap: var(--space-5);
		align-items: center;
		font-weight: var(--weight-semibold);
	}

	.order-line__total::after {
		width: 12px;
		font-size: var(--text-3xl);
		font-weight: var(--weight-regular);
		color: var(--text-secondary);
		text-align: center;
		content: '›';
	}

	.order-line[open] .order-line__total::after {
		content: '⌄';
	}

	.order-line__body {
		padding: var(--space-7) var(--space-8) var(--space-8);
		border-top: var(--border-w-hair) solid var(--border-default);
	}

	.order-line__notice {
		margin-bottom: var(--space-5);
	}

	.order-line__foot {
		display: flex;
		gap: var(--space-5);
		align-items: center;
		justify-content: space-between;
		margin-top: var(--space-4);
	}

	.over {
		color: var(--warning-fg);
	}

	.field-row {
		display: flex;
		gap: var(--control-gap);
	}

	.field {
		flex: 1;
		min-width: 0;
	}

	.field__label {
		display: block;
		margin-bottom: var(--space-3);
		font: var(--type-label);
		color: var(--text-secondary);
	}

	.order-line__body :global(.input),
	.table :global(.input) {
		padding: var(--space-5) var(--space-6);
	}

	.desktop-only {
		display: none;
	}

	.table {
		width: 100%;
		font-size: var(--text-md);
		border-collapse: collapse;
	}

	.table th {
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		line-height: 1.5;
		color: var(--text-secondary);
		text-align: left;
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	.table td {
		padding: var(--space-4);
		vertical-align: middle;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.table .meta {
		display: block;
	}

	.table .num {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.table .num :global(.input) {
		text-align: right;
	}

	.row--noted td {
		border-bottom: 0;
	}

	.row__note {
		padding-top: 0;
	}

	.col-qty {
		width: 80px;
	}

	.col-price {
		width: 110px;
	}

	.col-remove {
		width: 44px;
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		white-space: nowrap;
		clip-path: inset(50%);
	}

	@container (width >= 1024px) {
		.phone-only {
			display: none;
		}

		.table.desktop-only {
			display: table;
		}

		p.desktop-only {
			display: block;
		}
	}

	.fake-keyboard {
		position: fixed;
		right: 0;
		bottom: 0;
		left: 0;
		display: grid;
		place-items: center;
		height: 300px;
		color: #555;
		background: #c9ccd3;
	}

	.trigger--d {
		justify-content: center;
		min-height: 56px;
		margin: var(--space-6) 0;
		font-weight: var(--weight-semibold);
		color: var(--text-body);
		cursor: pointer;
		border-color: var(--action-secondary-border);
		border-radius: var(--radius-card);
	}

	.trigger--d > :global(.icon) {
		color: inherit;
	}

	@container (width >= 1024px) {
		.trigger--d {
			width: 50%;
			margin-inline: auto;
		}

		.trigger--d + .search__hint {
			text-align: center;
		}
	}

	@media (hover: hover) {
		.trigger--d:hover {
			background: var(--surface-subtle);
		}
	}

	@container (width < 1024px) {
		.search--trigger {
			margin: var(--space-6) 0;
			cursor: pointer;
		}

		.trigger--b,
		.trigger--c {
			justify-content: center;
			min-height: 56px;
			font-weight: var(--weight-semibold);
			border-radius: var(--radius-card);
		}

		.trigger--b {
			color: var(--text-body);
			border-color: var(--action-secondary-border);
		}

		.trigger--c {
			color: var(--action-primary-fg);
			background: var(--action-primary-bg);
			border-color: var(--action-primary-bg);
		}

		.trigger--b > :global(.icon),
		.trigger--c > :global(.icon) {
			color: inherit;
		}

		.picker {
			inset: var(--vv-top) 0 auto;
			max-width: none;
			max-height: none;
		}

		.picker--a {
			top: calc(var(--vv-top) + 12px);
			width: calc(100% - 24px);
			height: min(640px, calc(var(--vv-height) - 24px));
			margin: 0 auto;
		}

		.picker--d {
			top: calc(var(--vv-top) + 6px);
			width: calc(100% - 12px);
			height: calc(var(--vv-height) - 12px);
			margin: 0 auto;
		}

		.picker--b {
			width: 100%;
			height: var(--vv-height);
			margin: 0;
			border: 0;
			border-radius: 0;
		}

		.picker--c {
			top: calc(var(--vv-top) + var(--vv-height) * 0.12);
			width: 100%;
			height: calc(var(--vv-height) * 0.88);
			margin: 0;
			border-width: var(--border-w-strong) 0 0;
			border-radius: var(--radius-dialog) var(--radius-dialog) 0 0;
		}

		.picker--c .picker__head {
			order: 1;
			margin-top: auto;
			border-top: var(--border-w-hair) solid var(--border-default);
			border-bottom: 0;
		}
	}
</style>
