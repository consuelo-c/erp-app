<!-- PROTOTYPE, throwaway (#1268). Two Caja layouts, switch with ?variant=A|B. Never merge. -->
<script lang="ts">
	/* eslint-disable -- throwaway prototype (#1268) */
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Badge from '#lib/components/Badge.svelte';
	import Field from '#lib/components/Field.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import NotesMark from '#lib/components/NotesMark.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { formatInstantTime, formatLongDay, formatPeriod, formatShortDay } from '#lib/datetime.ts';
	import {
		formatBalance,
		formatPesos,
		formatReceiptNumber,
		formatSignedPesos
	} from '#lib/format.ts';
	import { CASH_CONCEPT_LABELS, PAYMENT_METHOD_LABELS } from '#lib/labels.ts';
	import type { CashBookRow } from '#lib/server/services/cash.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const VARIANTS = [
		{ key: 'A', name: 'Método chips · table on desktop' },
		{ key: 'B', name: 'Método in the search · rows grouped by day' }
	];
	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');

	const filters = $derived(data.book.filters);
	const conceptField = $derived(data.book.conceptField);
	const entries = $derived(data.book.entries);
	const totals = $derived(data.book.totals);
	const METHODS = [
		{ value: '', label: 'Todos' },
		...Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label }))
	];
	const methodLabel = $derived(
		filters.method ? PAYMENT_METHOD_LABELS[filters.method] : 'Todos los métodos'
	);

	const period = $derived(formatPeriod(filters.from, filters.to));
	const countLabel = $derived.by(() => {
		const count = `${data.book.total} ${1 === data.book.total ? 'movimiento' : 'movimientos'}`;
		const pages = data.book.pageCount;
		return 1 < pages ? `${count} · página ${filters.page} de ${pages}` : count;
	});

	const byDay = $derived(
		Object.entries(Object.groupBy(entries, (entry) => entry.movementDate)) as [
			string,
			CashBookRow[]
		][]
	);

	function pageHref(pageNumber: number): string {
		const kept = [...page.url.searchParams].filter(([name]) => 'pagina' !== name);
		const turned = 1 === pageNumber ? [] : [['pagina', String(pageNumber)]];
		return `?${new URLSearchParams([...kept, ...turned])}`;
	}

	function methodHref(method: string): string {
		const kept = [...page.url.searchParams].filter(
			([name]) => !['pagina', 'metodo'].includes(name)
		);
		return `?${new URLSearchParams([...kept, ...(method ? [['metodo', method]] : [])])}`;
	}

	function title(entry: CashBookRow): string {
		return null === entry.reversesReceipt
			? CASH_CONCEPT_LABELS[entry.concept]
			: `Contrario de #${formatReceiptNumber(entry.reversesReceipt)}`;
	}

	function link(entry: CashBookRow): string {
		if (null !== entry.receivableId) return `cuenta de cobro Nº ${entry.receivableId}`;
		if (null !== entry.orderId) return `pedido #${entry.orderId}`;
		return null === entry.weekNumber ? (entry.payee ?? '') : `Semana ${entry.weekNumber}`;
	}

	function joined(...parts: (string | null)[]): string {
		return parts.filter(Boolean).join(' · ');
	}

	function summary(entry: CashBookRow): string {
		if (null === entry.weekNumber && null === entry.orderId && null === entry.receivableId) {
			return joined(entry.description, entry.payee);
		}
		return joined(link(entry), entry.employeeName ?? entry.payee);
	}

	function detailHref(entry: CashBookRow): string {
		return resolve('/(app)/caja/[id]', { id: String(entry.id) });
	}
</script>

<svelte:head>
	<title>Caja · Banquetes Consuelo C</title>
</svelte:head>

{#snippet band()}
	{#if totals}
		<div class="band">
			{#if 'B' === variant}<p class="meta band__title">{methodLabel}</p>{/if}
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
		</div>
	{/if}
{/snippet}

{#snippet row(entry: CashBookRow, showDate: boolean)}
	<li class="row">
		<a class="row__link" href={detailHref(entry)}>
			<span class="row__main">
				<span class="row__title">
					<b>{title(entry)}</b>
					{#if entry.isReversed}<Badge tone="warning">Corregido</Badge>{/if}
					{#if entry.hasNotes}<NotesMark />{/if}
				</span>
				{#if summary(entry)}<span class="meta">{summary(entry)}</span>{/if}
				<span class="meta">
					{joined(
						showDate ? formatShortDay(entry.movementDate) : formatInstantTime(entry.recordedAt),
						`Recibo ${formatReceiptNumber(entry.receiptNumber)}`,
						PAYMENT_METHOD_LABELS[entry.method],
						`Registró ${entry.recordedByName}`
					)}
				</span>
			</span>
			<b class="row__amount {0 < entry.amount ? 'income' : 'expense'}">
				{formatSignedPesos(entry.amount)}
			</b>
		</a>
	</li>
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

	<ListSearchForm
		dates={{ from: filters.from, to: filters.to, isRequired: true }}
		text={{ label: 'Nombre o descripción', placeholder: 'Ej. Almacén Éxito', value: filters.text }}
	>
		{#snippet fields()}
			{#if 'B' === variant}
				<Field label="Método" id="search-metodo">
					<Select id="search-metodo" name="metodo" value={filters.method ?? ''}>
						{#each METHODS as option (option.value)}
							<option value={option.value}>{option.label}</option>
						{/each}
					</Select>
				</Field>
				<input type="hidden" name="variant" value="B" />
				<Field label="Concepto" id="search-concepto">
					<Select id="search-concepto" name="concepto" value={conceptField.selected}>
						{#each conceptField.options as option (option.value)}
							<option value={option.value}>{option.label}</option>
						{/each}
					</Select>
				</Field>
			{:else}
				<Field label="Concepto" id="search-concepto">
					<Select id="search-concepto" name="concepto" value={conceptField.selected}>
						{#each conceptField.options as option (option.value)}
							<option value={option.value}>{option.label}</option>
						{/each}
					</Select>
				</Field>
				<input type="hidden" name="variant" value={variant} />
				{#if filters.method}<input type="hidden" name="metodo" value={filters.method} />{/if}
			{/if}
		{/snippet}
	</ListSearchForm>

	{#if 'A' === variant}
		<nav class="chips" aria-label="Método">
			{#each METHODS as option (option.value)}
				{@const isCurrent = (filters.method ?? '') === option.value}
				<a
					class={['chip', isCurrent && 'chip--on']}
					href={methodHref(option.value)}
					aria-current={isCurrent ? 'true' : undefined}
				>
					{#if isCurrent}✓&nbsp;{/if}{option.label}
				</a>
			{/each}
		</nav>
	{/if}

	<ListCount isRestored={data.hasRestoredFilters}>{countLabel} · {period}</ListCount>
	{@render band()}

	{#if 0 === entries.length}
		<p class="meta empty">Ningún movimiento coincide con la búsqueda.</p>
	{:else if 'A' === variant}
		<ul class="rows phone-only">
			{#each entries as entry (entry.id)}
				{@render row(entry, true)}
			{/each}
		</ul>
		<table class="table desktop-only">
			<thead>
				<tr>
					<th>Fecha</th>
					<th>Recibo</th>
					<th>Movimiento</th>
					<th class="num">Valor</th>
					<th>Método</th>
					<th>Registró</th>
				</tr>
			</thead>
			<tbody>
				{#each entries as entry (entry.id)}
					<tr>
						<td class="nowrap">
							{formatShortDay(entry.movementDate)}
							<div class="meta">{formatInstantTime(entry.recordedAt)}</div>
						</td>
						<td class="nowrap">{formatReceiptNumber(entry.receiptNumber)}</td>
						<td>
							<a class="row-link" href={detailHref(entry)}><b>{title(entry)}</b></a>
							{#if entry.isReversed}<Badge tone="warning">Corregido</Badge>{/if}
							{#if entry.hasNotes}<NotesMark />{/if}
							<div class="meta">{summary(entry)}</div>
						</td>
						<td class="num nowrap">
							<b class={0 < entry.amount ? 'income' : 'expense'}>
								{formatSignedPesos(entry.amount)}
							</b>
						</td>
						<td>{PAYMENT_METHOD_LABELS[entry.method]}</td>
						<td>{entry.recordedByName}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{:else}
		<div class="days">
			{#each byDay as [day, dayEntries] (day)}
				<h2 class="day">{formatLongDay(day)}</h2>
				<ul class="rows">
					{#each dayEntries as entry (entry.id)}
						{@render row(entry, false)}
					{/each}
				</ul>
			{/each}
		</div>
	{/if}

	{#if 0 < entries.length}
		<div class="pages">
			<Pagination current={filters.page} count={data.book.pageCount} href={pageHref} />
		</div>
	{/if}
</Screen>

<PrototypeSwitcher variants={VARIANTS} />

<style>
	/* stylelint-disable */
	p {
		margin: 0;
	}

	.income {
		color: var(--income);
	}

	.expense {
		color: var(--expense);
	}

	.nowrap {
		white-space: nowrap;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		margin: var(--space-6) 0 var(--space-4);
	}

	.chip {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: var(--chip-pad-md);
		font: 500 var(--text-base) / 1.2 var(--font-sans);
		color: var(--text-body);
		text-decoration: none;
		background: var(--control-bg);
		border: var(--border-w) solid var(--control-border);
		border-radius: var(--radius-input);
	}

	.chip--on {
		background: var(--selected-bg, var(--surface-subtle));
		border-color: var(--selected-border, var(--border-strong));
	}

	.band {
		margin-top: var(--space-4);
	}

	.band__title {
		margin-bottom: var(--space-2);
	}

	.stat-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--space-4);
		max-width: 720px;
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

	.stat--income .stat__value {
		color: var(--income);
	}

	.stat--expense .stat__value {
		color: var(--expense);
	}

	.rows {
		padding: 0;
		margin: var(--space-8) 0 0;
		list-style: none;
	}

	.days {
		max-width: 880px;
	}

	.days .rows {
		margin-top: 0;
	}

	.day {
		margin: var(--space-9) 0 var(--space-2);
		font-size: var(--text-md);
		color: var(--text-secondary);
	}

	.row__link {
		display: flex;
		gap: var(--space-5);
		align-items: flex-start;
		justify-content: space-between;
		min-height: 44px;
		padding: var(--space-4) 0;
		color: inherit;
		text-decoration: none;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.row__link:hover {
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

	.empty {
		margin-top: var(--space-12);
		text-align: center;
	}

	.desktop-only {
		display: none;
	}

	.table {
		width: 100%;
		margin-top: var(--space-9);
		font-size: var(--text-md);
		border-collapse: collapse;
	}

	.table tbody tr {
		position: relative;
	}

	.table tbody tr:hover {
		background: var(--surface-subtle);
	}

	.row-link {
		color: inherit;
		text-decoration: none;
	}

	.row-link::after {
		position: absolute;
		inset: 0;
		content: '';
	}

	.table th {
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		text-align: left;
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	.table td {
		padding: var(--space-4);
		vertical-align: top;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.table .num {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.pages {
		margin-top: var(--space-8);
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
