<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Field from '#lib/components/Field.svelte';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import NotesMark from '#lib/components/NotesMark.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import ListCount from '#lib/components/ListCount.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { formatInstantTime, formatPeriod, formatShortDay } from '#lib/datetime.ts';
	import { formatBalance, formatPesos, formatSignedPesos } from '#lib/format.ts';
	import { CASH_CONCEPT_LABELS, PAYMENT_METHOD_LABELS } from '#lib/labels.ts';
	import { PAYMENT_METHODS, type CashBookEntry } from '#lib/server/services/cash.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const filters = $derived(data.book.filters);
	const conceptField = $derived(data.book.conceptField);
	const entries = $derived(data.book.entries);
	const totals = $derived(data.book.totals);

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

	function link(entry: CashBookEntry): string {
		if (null !== entry.receivableId) {
			return `cuenta de cobro Nº ${entry.receivableId}`;
		}
		if (null !== entry.orderId) {
			return `pedido #${entry.orderId}`;
		}
		return null === entry.weekNumber ? (entry.payee ?? '') : `Semana ${entry.weekNumber}`;
	}

	function party(entry: CashBookEntry): string {
		return entry.employeeName ?? entry.payee ?? '';
	}

	function joined(...parts: (string | null)[]): string {
		return parts.filter(Boolean).join(' · ');
	}

	function summary(entry: CashBookEntry): string {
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
		<table class="table phone-only">
			<thead>
				<tr>
					<th>Fecha</th>
					<th>Movimiento</th>
					<th class="num">Valor</th>
				</tr>
			</thead>
			<tbody>
				{#each entries as entry (entry.id)}
					<tr>
						<td class="nowrap">
							{formatShortDay(entry.movementDate)}
							<div class="meta">{formatInstantTime(entry.recordedAt)}</div>
						</td>
						<td>
							<a class="row-link" href={resolve('/(app)/caja/[id]', { id: String(entry.id) })}>
								{CASH_CONCEPT_LABELS[entry.concept]}
							</a>
							{#if entry.hasNotes}<NotesMark />{/if}
							<div class="meta">{summary(entry)}</div>
							<div class="meta">
								{joined(PAYMENT_METHOD_LABELS[entry.method], entry.recordedBy)}
							</div>
						</td>
						<td class="num nowrap">
							<b class={0 < entry.amount ? 'income' : 'expense'}>
								{formatSignedPesos(entry.amount)}
							</b>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>

		<table class="table desktop-only">
			<thead>
				<tr>
					<th>Fecha</th>
					<th>Concepto</th>
					<th class="num">Valor</th>
					<th>Método</th>
					<th>Relacionado</th>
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
						<td>
							<a class="row-link" href={resolve('/(app)/caja/[id]', { id: String(entry.id) })}>
								{CASH_CONCEPT_LABELS[entry.concept]}
							</a>
							{#if entry.hasNotes}<NotesMark />{/if}
							<div class="meta">{entry.description ?? party(entry)}</div>
						</td>
						<td class="num nowrap">
							<b class={0 < entry.amount ? 'income' : 'expense'}>
								{formatSignedPesos(entry.amount)}
							</b>
						</td>
						<td>{PAYMENT_METHOD_LABELS[entry.method]}</td>
						<td class="related">
							{#if null !== entry.receivableId}
								<a
									href={resolve('/(app)/cuentas-de-cobro/[id]', {
										id: String(entry.receivableId)
									})}
								>
									{link(entry)}
								</a>
							{:else if null !== entry.orderId}
								<a href={resolve('/(app)/pedidos/[id]', { id: String(entry.orderId) })}>
									{link(entry)}
								</a>
							{:else}
								{link(entry)}
							{/if}
						</td>
						<td>{entry.recordedBy}</td>
					</tr>
				{/each}
			</tbody>
		</table>

		<div class="pages">
			<Pagination current={filters.page} count={data.book.pageCount} href={pageHref} />
		</div>
	{/if}
</Screen>

<style>
	p {
		margin: 0;
	}

	.table tbody tr {
		position: relative;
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

	.related a {
		position: relative;
		z-index: 1;
	}

	.desktop-only {
		display: none;
	}

	.pages {
		margin-top: var(--space-8);
	}

	.nowrap {
		white-space: nowrap;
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

	.table {
		width: 100%;
		margin-top: var(--space-9);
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
		vertical-align: top;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.table .num {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.empty {
		display: flex;
		flex-direction: column;
		gap: var(--space-8);
		align-items: center;
		margin-top: var(--space-12);
		text-align: center;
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
