<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { useErrorClearing } from '#lib/form-errors.svelte.ts';
	import IconButton from '#lib/components/IconButton.svelte';
	import Input from '#lib/components/Input.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import { formatPesos } from '#lib/format.ts';
	import { parseQuantity } from '#lib/payroll.ts';
	import { isOtherProduct, rentedLines } from '#lib/orders.ts';
	import { addOtherProduct, toFormLine, type FormLine } from '#lib/priced-draft.ts';
	import type { OrderDetail } from '#lib/server/services/orders.ts';
	import type { OrderItem } from '#lib/server/services/priced-documents.ts';
	import type { CatalogProduct } from '#lib/server/services/products.ts';
	import { OTHER_PRODUCT } from './order-form';
	import ProductPicker from './ProductPicker.svelte';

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
		isFrozen?: boolean;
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
		isFrozen = false,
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

	function shortOf(line: FormLine): number {
		return parseQuantity(line.qty) - (availableOf(line.productId) ?? 0);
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

	const maxNote = $derived(
		original ? `Máximo, lo que tiene el pedido #${original.id}. Con su precio.` : ''
	);

	const tableRows = $derived(
		original
			? rentedLines(original.items).map((item) => {
					const index = lines.findIndex((line) => item.product_id === line.productId);
					return { item, index, line: lines[index] as FormLine | undefined };
				})
			: lines.map((line, index) => ({ item: undefined, index, line: line as FormLine | undefined }))
	);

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
		add(product);
		await tick();
		const inputs = document.querySelectorAll<HTMLInputElement>(`[data-qty="${product.id}"]`);
		openLineOf(inputs);
		const shown = [...inputs].find((input) => null !== input.offsetParent);
		shown?.focus();
		shown?.select();
	}

	async function pickOtherProduct() {
		lines = addOtherProduct(lines);
		const added = lines[lines.length - 1].productId;
		await tick();
		const inputs = document.querySelectorAll<HTMLInputElement>(`[data-name="${added}"]`);
		openLineOf(inputs);
		[...inputs].find((input) => null !== input.offsetParent)?.focus();
	}
</script>

{#snippet overNotice(line: FormLine)}
	<Notice tone="warning">
		⚠ Faltan {shortOf(line)}
		{line.name} — Disponible: {availableOf(line.productId)} — supera el inventario. Puedes continuar igual.
	</Notice>
{/snippet}

<div class="lines__head">
	<h2 class="section-title">Productos</h2>
	<span class="meta">{countLabel}</span>
</div>

{#if original}
	<p class="field__hint">{maxNote}</p>
	<fieldset class="picks phone-only">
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
					{#if isOver(line)}<span class="over">Faltan {shortOf(line)}</span>{/if}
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
							readonly={isFrozen}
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
							readonly={isFrozen}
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
							readonly={isFrozen}
							bind:value={line.unitPrice}
						/>
					</div>
				</div>
				{#each LINE_FIELDS as key (key)}
					{#if errorOf(`${field}.${index}.${key}`)}
						<p class="field-error">{errorOf(`${field}.${index}.${key}`)}</p>
					{/if}
				{/each}
				<div class="order-line__foot">
					<span class="meta">
						{#if isOther(line)}
							Se cobra una vez · Total {formatPesos(lineTotals[index])}
						{:else}
							Lista {formatPesos(line.listPrice)} · {totalLabel}
							{formatPesos(lineTotals[index])}
						{/if}
					</span>
					{#if !isFrozen}
						<IconButton
							icon="trash"
							label="Quitar {line.name}"
							onclick={() => remove(line.productId)}
						/>
					{/if}
				</div>
				{#if showsAvailabilityOf(line)}
					<p class="meta">{availabilityText(line.productId)}</p>
				{/if}
			</div>
		</details>
	{/each}
</div>

{#if lines.length || original}
	<table class="table desktop-only">
		<thead>
			<tr>
				{#if original}<th class="col-pick"><span class="visually-hidden">Incluir</span></th>{/if}
				<th>Producto</th>
				<th class="num col-qty">Cant.</th>
				<th class="num">Lista</th>
				<th class="num col-price">A cobrar</th>
				<th class="num">{totalLabel}</th>
				<th class="col-remove"><span class="visually-hidden">Quitar</span></th>
			</tr>
		</thead>
		<tbody>
			{#each tableRows as { item, line, index } (line?.productId ?? item?.product_id)}
				{#if undefined === line}
					<tr>
						<td class="col-pick">
							<input
								type="checkbox"
								aria-label="Incluir {item!.name}"
								onchange={() => toggle(item!)}
							/>
						</td>
						<td>{item!.name} <span class="meta">hasta {item!.qty}</span></td>
						<td colspan="5"></td>
					</tr>
				{:else}
					<tr class={{ 'row--noted': isNoted(line, index) }}>
						{#if original}
							<td class="col-pick">
								<input
									type="checkbox"
									aria-label="Incluir {line.name}"
									checked
									onchange={() => remove(line.productId)}
								/>
							</td>
						{/if}
						<td>
							{#if isOther(line)}
								<Input
									data-name={line.productId}
									placeholder={OTHER_PRODUCT}
									aria-label="Nombre del producto"
									aria-invalid={undefined !== errorOf(`${field}.${index}.name`)}
									oninput={() => clear(errorOf(`${field}.${index}.name`))}
									readonly={isFrozen}
									bind:value={line.name}
								/>
								<span class="meta">Se cobra una vez</span>
							{:else}
								{line.name}
							{/if}
							{#if showsAvailabilityOf(line)}
								<span class="meta">{availabilityText(line.productId)}</span>
							{/if}
						</td>
						<td class="num">
							<Input
								data-qty={line.productId}
								inputmode="numeric"
								aria-label="Cantidad de {line.name}"
								aria-invalid={undefined !== errorOf(`${field}.${index}.qty`)}
								oninput={() => clear(errorOf(`${field}.${index}.qty`))}
								readonly={isFrozen}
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
								readonly={isFrozen}
								bind:value={line.unitPrice}
							/>
						</td>
						<td class="num"><b>{formatPesos(lineTotals[index])}</b></td>
						<td class="num">
							{#if !isFrozen}
								<IconButton
									icon="trash"
									label="Quitar {line.name}"
									onclick={() => remove(line.productId)}
								/>
							{/if}
						</td>
					</tr>
					{#if isNoted(line, index)}
						<tr>
							<td colspan={original ? 7 : 6} class="row__note">
								{#if isOver(line)}{@render overNotice(line)}{/if}
								{#each LINE_FIELDS as key (key)}
									{#if errorOf(`${field}.${index}.${key}`)}
										<p class="field-error">{errorOf(`${field}.${index}.${key}`)}</p>
									{/if}
								{/each}
							</td>
						</tr>
					{/if}
				{/if}
			{/each}
		</tbody>
	</table>
{/if}

<div class="subtotal">
	<span>Subtotal</span><span>{formatPesos(subtotal)}</span>
</div>

{#if !original && !isFrozen}
	<ProductPicker
		{products}
		{availabilityText}
		error={errorOf(field)}
		onpick={pick}
		onpickother={pickOtherProduct}
	/>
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
		accent-color: var(--selected-bg);
	}

	.col-pick {
		width: 48px;
	}

	.col-pick input {
		width: 20px;
		height: 20px;
		margin: 0;
		accent-color: var(--selected-bg);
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
		text-wrap: pretty;
	}

	.field-error {
		margin: var(--space-3) 0;
		font-size: var(--text-label);
		color: var(--message-error-fg);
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
		color: var(--message-warning-fg);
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
	}
</style>
