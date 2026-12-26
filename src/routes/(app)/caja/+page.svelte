<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Badge from '#lib/components/Badge.svelte';
	import Field from '#lib/components/Field.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import NotesMark from '#lib/components/NotesMark.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { formatInstantTime, formatLongDay, formatPeriod } from '#lib/datetime.ts';
	import {
		formatBalance,
		formatPesos,
		formatReceiptNumber,
		formatSignedPesos
	} from '#lib/format.ts';
	import { CASH_CONCEPT_LABELS, PAYMENT_METHOD_LABELS } from '#lib/labels.ts';
	import { PAYMENT_METHODS, type CashBookRow } from '#lib/server/services/cash.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const filters = $derived(data.book.filters);
	const conceptField = $derived(data.book.conceptField);
	const entries = $derived(data.book.entries);
	const totals = $derived(data.book.totals);
	const byDay = $derived(
		Object.entries(Object.groupBy(entries, (entry) => entry.movementDate)) as [
			string,
			CashBookRow[]
		][]
	);

	const methodLabel = $derived(
		filters.method ? PAYMENT_METHOD_LABELS[filters.method] : 'Todos los métodos'
	);
	const period = $derived(formatPeriod(filters.from, filters.to));
	const countLabel = $derived.by(() => {
		const count = `${data.book.total} ${1 === data.book.total ? 'movimiento' : 'movimientos'}`;
		const pages = data.book.pageCount;
		return 1 < pages ? `${count} · página ${filters.page} de ${pages}` : count;
	});

	function pageHref(pageNumber: number): string {
		const kept = [...page.url.searchParams].filter(([name]) => 'pagina' !== name);
		const turned = 1 === pageNumber ? [] : [['pagina', String(pageNumber)]];
		return `?${new URLSearchParams([...kept, ...turned])}`;
	}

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

	<ListSearchForm
		dates={{ from: filters.from, to: filters.to, isRequired: true }}
		text={{ label: 'Nombre o descripción', placeholder: 'Ej. Almacén Éxito', value: filters.text }}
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
	<ListCount isRestored={data.hasRestoredFilters}>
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
		<div class="empty">
			<p class="meta">Ningún movimiento coincide con la búsqueda.</p>
		</div>
	{:else}
		{#each byDay as [day, dayEntries] (day)}
			<h2 class="day">{formatLongDay(day)}</h2>
			<ul class="rows">
				{#each dayEntries as entry (entry.id)}
					<li>
						<a class="row" href={resolve('/(app)/caja/[id]', { id: String(entry.id) })}>
							<span class="row__main">
								<span class="row__title">
									<b>{title(entry)}</b>
									{#if entry.isReversed}<Badge tone="warning">Corregido</Badge>{/if}
									{#if entry.hasNotes}<NotesMark />{/if}
								</span>
								{#if summary(entry)}<span class="meta">{summary(entry)}</span>{/if}
								<span class="meta">
									{joined(
										formatInstantTime(entry.recordedAt),
										`${0 < entry.amount ? 'Recibo' : 'Comprobante'} ${formatReceiptNumber(entry.receiptNumber)}`,
										PAYMENT_METHOD_LABELS[entry.method],
										`Registró ${entry.recordedByName}`
									)}
								</span>
							</span>
							<b class={['row__amount', 0 < entry.amount ? 'income' : 'expense']}>
								{formatSignedPesos(entry.amount)}
							</b>
						</a>
					</li>
				{/each}
			</ul>
		{/each}

		<div class="pages">
			<Pagination current={filters.page} count={data.book.pageCount} href={pageHref} />
		</div>
	{/if}
</Screen>

<style>
	p {
		margin: 0;
	}

	.day {
		margin: var(--space-9) 0 var(--space-2);
		font-size: var(--text-md);
		color: var(--text-secondary);
	}

	.rows {
		padding: 0;
		margin: 0;
		list-style: none;
	}

	.row {
		box-sizing: border-box;
		display: flex;
		gap: var(--space-6);
		align-items: flex-start;
		justify-content: space-between;
		min-height: var(--tap-min);
		padding: var(--space-4) 0;
		color: inherit;
		text-decoration: none;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.row:hover {
		background: var(--surface-subtle);
	}

	.row__main {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}

	.row__title {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: center;
	}

	.row__amount {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.pages {
		margin-top: var(--space-8);
	}

	.stat-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--space-4);
	}

	.stat {
		min-width: 0;
		padding: var(--space-5);
		text-align: center;
		background: var(--surface-subtle);
		border-radius: var(--radius-input);
	}

	.stat__label {
		font-size: var(--text-xs);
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

	.empty {
		display: flex;
		flex-direction: column;
		gap: var(--space-8);
		align-items: center;
		margin-top: var(--space-12);
		text-align: center;
	}
</style>
