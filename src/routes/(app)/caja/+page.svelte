<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge from '#lib/components/Badge.svelte';
	import Field from '#lib/components/Field.svelte';
	import ListingEmpty from '#lib/components/ListingEmpty.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import NotesMark from '#lib/components/NotesMark.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import ListingCard from '#lib/components/ListingCard.svelte';
	import ListingTable, { type ListingColumn } from '#lib/components/ListingTable.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { formatCivilDate, formatPeriod } from '#lib/datetime.ts';
	import { getActiveSort, getSortParameters } from '#lib/list-sort.ts';
	import {
		formatBalance,
		formatListCount,
		formatPesos,
		formatReceiptNumber,
		formatSignedPesos
	} from '#lib/format.ts';
	import { CASH_CONCEPT_LABELS, PAYMENT_METHOD_LABELS } from '#lib/labels.ts';
	import { PAYMENT_METHODS } from '#lib/payment-methods.ts';
	import CashMovementDetails from './CashMovementDetails.svelte';
	import type { CashBookRow } from '#lib/server/services/cash.ts';
	import type { PageProps } from './$types';

	const DESCRIPTION_LENGTH = 30;

	let { data }: PageProps = $props();

	const filters = $derived(data.book.filters);
	const conceptField = $derived(data.book.conceptField);
	const entries = $derived(data.book.entries);
	const totals = $derived(data.book.totals);
	const sort = $derived(getActiveSort(filters));

	const COLUMNS: ListingColumn[] = [
		{ key: 'date', label: 'Fecha', sort: 'date' },
		{ key: 'concept', label: 'Concepto', sort: 'concept', main: true },
		{ key: 'description', label: 'Descripción', sort: 'description' },
		{ key: 'receipt', label: 'Recibo/Comprobante', sort: 'receipt' },
		{ key: 'badges', label: 'Etiquetas', badges: true },
		{ key: 'amount', label: 'Monto', sort: 'amount', end: true },
		{ key: 'info', label: 'ⓘ', info: true }
	];

	const methodLabel = $derived(
		filters.method ? PAYMENT_METHOD_LABELS[filters.method] : 'Todos los métodos'
	);
	const period = $derived(formatPeriod(filters.from, filters.to));
	const countLabel = $derived(
		formatListCount(data.book.total, ['movimiento', 'movimientos'], {
			page: filters.page,
			pageCount: data.book.pageCount
		})
	);

	function link(entry: CashBookRow): string {
		if (null !== entry.receivableId) {
			return `cuenta de cobro Nº ${entry.receivableId}`;
		}
		if (null !== entry.orderId) {
			return `pedido #${entry.orderId}`;
		}
		return null === entry.weekNumber ? (entry.payee ?? '') : `Semana ${entry.weekNumber}`;
	}

	function title(entry: CashBookRow): string {
		return null === entry.reversesReceipt
			? CASH_CONCEPT_LABELS[entry.concept]
			: `Contrario de #${formatReceiptNumber(entry.reversesReceipt)}`;
	}

	function party(entry: CashBookRow): string {
		return entry.employeeName ?? entry.payee ?? '';
	}

	function joined(...parts: (string | null)[]): string {
		return parts.filter(Boolean).join(' · ');
	}

	function short(text: string): string {
		return DESCRIPTION_LENGTH < text.length
			? `${text.slice(0, DESCRIPTION_LENGTH).trimEnd()}…`
			: text;
	}

	function receipt(entry: CashBookRow): string {
		return `${0 < entry.amount ? 'Recibo' : 'Comprobante'} ${formatReceiptNumber(entry.receiptNumber)}`;
	}

	function openHref(entry: CashBookRow): string {
		return resolve('/(app)/caja/[id]', { id: String(entry.id) });
	}

	function summary(entry: CashBookRow): string {
		if (null === entry.weekNumber && null === entry.orderId && null === entry.receivableId) {
			return joined(entry.description, entry.payee);
		}
		return joined(link(entry), party(entry));
	}
</script>

<svelte:head>
	<title>Caja · Banquetes Consuelo C</title>
</svelte:head>

{#snippet badgeList(entry: CashBookRow)}
	{#if entry.isReversed}<Badge tone="warning">Corregido</Badge>{/if}
	{#if entry.hasNotes}<NotesMark />{/if}
{/snippet}

{#snippet amountOf(entry: CashBookRow)}
	<b class={0 < entry.amount ? 'income' : 'expense'}>{formatSignedPesos(entry.amount)}</b>
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Caja">
			{#snippet actions()}
				{#if data.canRecord}
					<ListAction label="Registrar" href={resolve('/(app)/pagos')} />
				{/if}
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if !data.book.hasRecords}
		<ListingEmpty><p>Aún no hay movimientos.</p></ListingEmpty>
	{:else}
		<ListSearchForm
			fieldNames={['metodo', 'concepto']}
			clearHref="{resolve('/(app)/caja')}?limpiar"
			kept={getSortParameters(filters)}
			dates={{ from: filters.from, to: filters.to, isRequired: true }}
			text={{
				label: 'Nombre o descripción',
				placeholder: 'Ej. Almacén Éxito',
				value: filters.text
			}}
		>
			{#snippet fields()}
				<Field label="Método" id="search-metodo">
					<Select id="search-metodo" name="metodo" value={filters.method ?? ''}>
						<option value="">Todos</option>
						{#each PAYMENT_METHODS as method (method)}
							<option value={method}>{PAYMENT_METHOD_LABELS[method]}</option>
						{/each}
					</Select>
				</Field>
				<Field label="Concepto" id="search-concepto">
					<Select id="search-concepto" name="concepto" value={conceptField.selected}>
						{#each conceptField.options as option (option.value)}
							<option value={option.value}>{option.label}</option>
						{/each}
					</Select>
				</Field>
			{/snippet}
		</ListSearchForm>
		<ListCount>
			{countLabel} · {period} · {methodLabel}
		</ListCount>

		{#if totals}
			<div class="stat-grid">
				<div class="stat stat--income">
					<div class="stat__label">Entradas</div>
					<div class="stat__value">{formatPesos(totals.inflow)}</div>
				</div>
				<div class="stat stat--expense">
					<div class="stat__label">Salidas</div>
					<div class="stat__value">{formatPesos(totals.outflow)}</div>
				</div>
				<div class="stat">
					<div class="stat__label">Neto</div>
					<div class="stat__value">{formatBalance(totals.net)}</div>
				</div>
			</div>
		{/if}

		{#if 0 === entries.length}
			<ListingEmpty><p>Ningún movimiento coincide con estos filtros.</p></ListingEmpty>
		{:else}
			{#each entries as entry (entry.id)}
				<ListingCard href={openHref(entry)}>
					{#snippet badges()}{@render badgeList(entry)}{/snippet}
					{title(entry)}
					{#snippet secondary()}
						<div>{formatCivilDate(entry.movementDate)} · {receipt(entry)}</div>
						{#if summary(entry)}<div>{short(summary(entry))}</div>{/if}
					{/snippet}
					{#snippet amount()}{@render amountOf(entry)}{/snippet}
					{#snippet details()}
						<CashMovementDetails {entry} description={summary(entry)} />
					{/snippet}
				</ListingCard>
			{/each}
			<ListingTable
				columns={COLUMNS}
				rows={entries}
				rowKey={(entry) => entry.id}
				active={sort}
				href={openHref}
			>
				{#snippet cell(entry, column)}
					{#if 'date' === column.key}
						{formatCivilDate(entry.movementDate)}
					{:else if 'concept' === column.key}
						<b>{title(entry)}</b>
					{:else if 'description' === column.key}
						{short(summary(entry))}
					{:else if 'receipt' === column.key}
						{receipt(entry)}
					{:else}
						{@render amountOf(entry)}
					{/if}
				{/snippet}
				{#snippet badges(entry)}{@render badgeList(entry)}{/snippet}
				{#snippet panel(entry)}
					<CashMovementDetails {entry} description={summary(entry)} />
				{/snippet}
			</ListingTable>

			<Pagination current={filters.page} count={data.book.pageCount} />
		{/if}
	{/if}
</Screen>

<style>
	p {
		margin: 0;
	}

	.stat-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--space-4);
		margin-bottom: var(--space-8);
	}

	.stat {
		min-width: 0;
		padding: var(--space-5);
		text-align: center;
		background: var(--surface-subtle);
		border-radius: var(--radius-input);
	}

	.stat__label {
		font-size: var(--text-label);
		color: var(--text-secondary);
	}

	.stat__value {
		font-weight: var(--weight-bold);
	}

	.stat--income .stat__value,
	.income {
		color: var(--income);
	}

	.stat--expense .stat__value,
	.expense {
		color: var(--expense);
	}
</style>
