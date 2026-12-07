<script lang="ts">
	import { resolve } from '$app/paths';
	import Button from '$lib/components/Button.svelte';
	import ListSearchForm from '$lib/components/ListSearchForm.svelte';
	import NotesMark from '$lib/components/NotesMark.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import { formatInstantTime, formatPeriod, formatShortDay } from '$lib/datetime';
	import { formatBalance, formatPesos, formatSignedPesos } from '$lib/format';
	import { CASH_CONCEPT_LABELS, PAYMENT_METHOD_LABELS } from '$lib/labels';
	import type { CashBookEntry } from '$lib/server/services/cash';
	import type { PageProps } from './$types';
	// PROTOTYPE (#886)
	import PrototypeSwitcher from '$lib/components/PrototypeSwitcher.svelte';
	import VariantA from './concepto-prototype/VariantA.svelte';
	import VariantB from './concepto-prototype/VariantB.svelte';
	import VariantC from './concepto-prototype/VariantC.svelte';

	// An auditable record, not a day's close: no opening balance, and the net mixes cash with
	// transfers. Rows on a phone, a wider table from 1024px; the search form always above, a GET
	// form, so a search is a URL. A row opens its movement's page. A profit-and-loss line's
	// `?concepto=` narrows the book until the next search, which doesn't post it.
	let { data }: PageProps = $props();
	const variant = $derived(data.variant);
	const variantProps = $derived({
		concepts: data.book.filters.concepts,
		seesPayroll: data.seesPayroll
	});

	const filters = $derived(data.book.filters);
	const entries = $derived(data.book.entries);
	const totals = $derived(data.book.totals);

	const period = $derived(formatPeriod(filters.from, filters.to));

	// The link: the cuenta de cobro whose payment it's part of, else the order it belongs to, the
	// payroll week it pays, or a standalone movement's party.
	function link(entry: CashBookEntry): string {
		if (null !== entry.receivableId) {
			return `cuenta de cobro Nº ${entry.receivableId}`;
		}
		if (null !== entry.orderId) {
			return `pedido #${entry.orderId}`;
		}
		return null === entry.weekNumber ? (entry.payee ?? '') : `Semana ${entry.weekNumber}`;
	}

	// Who the money went to or came from: the employee paid, or the payee.
	function party(entry: CashBookEntry): string {
		return entry.employeeName ?? entry.payee ?? '';
	}

	function joined(...parts: (string | null)[]): string {
		return parts.filter(Boolean).join(' · ');
	}

	// A phone's second line: what it was and for whom.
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
		<ScreenHeader title="Caja" />
	{/snippet}

	<ListSearchForm
		textLabel="Nombre o descripción"
		placeholder="Ej. Almacén Éxito"
		text={filters.text}
		from={filters.from}
		to={filters.to}
	>
		<!-- PROTOTYPE (#886) -->
		{#if 'A' === variant}<VariantA {...variantProps} />
		{:else if 'B' === variant}<VariantB {...variantProps} />
		{:else}<VariantC {...variantProps} />{/if}
		<input type="hidden" name="variant" value={variant} />
	</ListSearchForm>
	<PrototypeSwitcher
		current={variant}
		variants={['A', 'B', 'C']}
		names={{ ['A']: 'Un concepto', ['B']: 'Chips', ['C']: 'Líneas de P&G' }}
	/>
	<p class="meta count">
		{entries.length}
		{1 === entries.length ? 'movimiento' : 'movimientos'} · {period}
	</p>

	<!-- The period's net, not a cash balance: it mixes cash with transfers. Only for the roles that
	     see what the company made. -->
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
							<a class="row-link" href={resolve('/(app)/caja/[id]', { id: String(entry.id) })}
								>{CASH_CONCEPT_LABELS[entry.concept]}</a
							>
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
							<a class="row-link" href={resolve('/(app)/caja/[id]', { id: String(entry.id) })}
								>{CASH_CONCEPT_LABELS[entry.concept]}</a
							>
							{#if entry.hasNotes}<NotesMark />{/if}
							<div class="meta">{entry.description ?? party(entry)}</div>
						</td>
						<td class="num nowrap">
							<b class={0 < entry.amount ? 'income' : 'expense'}>
								{formatSignedPesos(entry.amount)}
							</b>
						</td>
						<td>{PAYMENT_METHOD_LABELS[entry.method]}</td>
						<!-- Above the row's link, so the order or cuenta opens instead of the movement. -->
						<td class="related">
							{#if null !== entry.receivableId}
								<a
									href={resolve('/(app)/cuentas-de-cobro/[id]', {
										id: String(entry.receivableId)
									})}>{link(entry)}</a
								>
							{:else if null !== entry.orderId}
								<a href={resolve('/(app)/pedidos/[id]', { id: String(entry.orderId) })}
									>{link(entry)}</a
								>
							{:else}
								{link(entry)}
							{/if}
						</td>
						<td>{entry.recordedBy}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}

	{#if data.canRecord}
		<div class="screen__action">
			<Button href={resolve('/(app)/caja/registrar')}>Registrar</Button>
		</div>
	{/if}
</Screen>

<style>
	p {
		margin: 0;
	}

	/* The concept is the row's link, and its hit area covers the whole row. */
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

	.count {
		margin-bottom: var(--space-7);
	}

	.nowrap {
		white-space: nowrap;
	}

	/* Stat tiles: the period's totals. */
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
