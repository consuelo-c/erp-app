<!-- PROTOTYPE: Caja listing variants for #1400, throwaway (prototype/* branch only). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge from '#lib/components/Badge.svelte';
	import Card from '#lib/components/Card.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import NotesMark from '#lib/components/NotesMark.svelte';
	import SortHeader from '#lib/components/SortHeader.svelte';
	import { formatCivilDate, formatInstant } from '#lib/datetime.ts';
	import { formatReceiptNumber, formatSignedPesos } from '#lib/format.ts';
	import { PAYMENT_METHOD_LABELS } from '#lib/labels.ts';
	import type { CashBookRow } from '#lib/server/services/cash.ts';

	let {
		entries,
		variant,
		title,
		summary
	}: {
		entries: CashBookRow[];
		variant: string;
		title: (entry: CashBookRow) => string;
		summary: (entry: CashBookRow) => string;
	} = $props();

	const sort = { column: 'date', direction: 'desc' } as const;
	let openId = $state<number | null>(null);

	const openHref = (id: number) => resolve('/(app)/caja/[id]', { id: String(id) });
	const receipt = (entry: CashBookRow) =>
		`${0 < entry.amount ? 'Recibo' : 'Comprobante'} ${formatReceiptNumber(entry.receiptNumber)}`;
	const short = (text: string) => (30 < text.length ? `${text.slice(0, 30).trimEnd()}…` : text);
</script>

{#snippet details(entry: CashBookRow)}
	<dl class="details">
		<dt>Registrado</dt>
		<dd>{formatInstant(entry.recordedAt)}</dd>
		<dt>Registró</dt>
		<dd>{entry.recordedBy}</dd>
		<dt>Método</dt>
		<dd>{PAYMENT_METHOD_LABELS[entry.method]}</dd>
		{#if summary(entry)}
			<dt>Descripción</dt>
			<dd>{summary(entry)}</dd>
		{/if}
	</dl>
{/snippet}

{#snippet badges(entry: CashBookRow)}
	<span class="badges">
		{#if entry.isReversed}<Badge tone="warning">Corregido</Badge>{/if}
		{#if entry.hasNotes}<NotesMark />{/if}
	</span>
{/snippet}

<div class="phone-only">
	{#each entries as entry (entry.id)}
		<div class="wrap">
			<Card>
				{#snippet head()}
					<span class="meta">{formatCivilDate(entry.movementDate)} · {receipt(entry)}</span>
					{@render badges(entry)}
				{/snippet}
				<div class="card-body">
					<div class="card-main">
						<a class="row-link name" href={openHref(entry.id)}>{title(entry)}</a>
						{#if summary(entry)}<span class="secondary">{short(summary(entry))}</span>{/if}
					</div>
					<b class={['amount', 0 < entry.amount ? 'income' : 'expense']}>
						{formatSignedPesos(entry.amount)}
					</b>
				</div>
				{#if 'C' === variant}
					<button
						class="info info--card"
						type="button"
						aria-expanded={openId === entry.id}
						aria-label="Más información"
						onclick={() => (openId = openId === entry.id ? null : entry.id)}
					>
						<Icon name="info" />
					</button>
					{#if openId === entry.id}<div class="card-panel">{@render details(entry)}</div>{/if}
				{/if}
			</Card>
		</div>
	{/each}
</div>

<table class="table desktop-only">
	<thead>
		<tr>
			<SortHeader label="Fecha" column="date" active={sort} />
			<SortHeader label="Concepto" column="concept" active={sort} />
			<th>Descripción</th>
			<SortHeader label="Recibo" column="receipt" active={sort} />
			<th class="col-badges">Etiquetas</th>
			<SortHeader label="Monto" column="amount" active={sort} isNumeric />
			{#if 'B' !== variant}<th class="col-info"><span class="visually-hidden">Más</span></th>{/if}
		</tr>
	</thead>
	<tbody>
		{#each entries as entry (entry.id)}
			<tr class={['row', 'B' === variant && 'row--hovercard']}>
				<td class="nowrap">
					{formatCivilDate(entry.movementDate)}
					{#if 'B' === variant}<div class="popover popover--row">{@render details(entry)}</div>{/if}
				</td>
				<td><a class="row-link" href={openHref(entry.id)}><b>{title(entry)}</b></a></td>
				<td class="nowrap secondary">{short(summary(entry))}</td>
				<td class="nowrap">{receipt(entry)}</td>
				<td class="col-badges">{@render badges(entry)}</td>
				<td class="num nowrap">
					<b class={0 < entry.amount ? 'income' : 'expense'}>{formatSignedPesos(entry.amount)}</b>
				</td>
				{#if 'A' === variant}
					<td class="col-info">
						<span class="tip">
							<button class="info" type="button" aria-label="Más información">
								<Icon name="info" />
							</button>
							<span class="popover">{@render details(entry)}</span>
						</span>
					</td>
				{:else if 'C' === variant}
					<td class="col-info">
						<button
							class="info"
							type="button"
							aria-expanded={openId === entry.id}
							aria-label="Más información"
							onclick={() => (openId = openId === entry.id ? null : entry.id)}
						>
							<Icon name="info" />
						</button>
					</td>
				{/if}
			</tr>
			{#if 'C' === variant && openId === entry.id}
				<tr class="panel-row">
					<td colspan="7">{@render details(entry)}</td>
				</tr>
			{/if}
		{/each}
	</tbody>
</table>

<style>
	.phone-only {
		display: block;
	}

	.desktop-only {
		display: none;
	}

	.wrap {
		position: relative;
	}

	.badges {
		display: inline-flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}

	.meta,
	.secondary {
		font-size: var(--text-md);
		color: var(--text-secondary);
	}

	.card-body {
		display: flex;
		gap: var(--space-6);
		align-items: center;
		justify-content: space-between;
	}

	.card-main {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.name {
		font-size: var(--text-base);
		font-weight: var(--weight-bold);
		overflow-wrap: anywhere;
	}

	.amount {
		flex: none;
	}

	.income {
		color: var(--income);
	}

	.expense {
		color: var(--expense);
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

	.info {
		position: relative;
		z-index: 1;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		padding: 0;
		color: var(--text-secondary);
		cursor: pointer;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-round);
	}

	.info[aria-expanded='true'] {
		color: var(--text-body);
		border-color: var(--border-strong);
	}

	.info--card {
		width: 48px;
		height: 48px;
		margin-top: var(--space-4);
	}

	.card-panel {
		margin-top: var(--space-4);
		padding-top: var(--space-4);
		border-top: var(--border-w-hair) solid var(--border-default);
	}

	.details {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: var(--space-2) var(--space-6);
		margin: 0;
		font-size: var(--text-md);
	}

	.details dt {
		color: var(--text-secondary);
	}

	.details dd {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.tip {
		position: relative;
		display: inline-block;
	}

	.popover {
		position: absolute;
		top: calc(100% + var(--space-2));
		right: 0;
		z-index: 5;
		display: none;
		width: 320px;
		padding: var(--space-5);
		text-align: left;
		white-space: normal;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-strong);
		border-radius: var(--radius-input);
		box-shadow: 0 6px 20px rgb(0 0 0 / 14%);
	}

	.tip:hover .popover,
	.tip:focus-within .popover {
		display: block;
	}

	.popover--row {
		top: 100%;
		left: var(--space-4);
		right: auto;
	}

	.row--hovercard:hover .popover--row {
		display: block;
		animation: appear 0s 400ms both;
	}

	@keyframes appear {
		from {
			visibility: hidden;
		}
	}

	.table {
		width: 100%;
		font-size: var(--text-base);
		border-collapse: collapse;
	}

	.table :global(th) {
		position: sticky;
		top: 0;
		z-index: 2;
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		text-align: left;
		background: var(--surface-subtle);
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	.table td {
		padding: var(--space-4);
		vertical-align: middle;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.table tbody tr {
		position: relative;
	}

	.table tbody tr.row:nth-child(even) {
		background: color-mix(in srgb, var(--surface-subtle) 40%, transparent);
	}

	.table tbody tr.row:hover {
		background: var(--surface-highlight);
	}

	.panel-row td {
		padding: var(--space-5) var(--space-6) var(--space-6);
		background: var(--surface-subtle);
	}

	.col-badges {
		width: 1%;
		min-width: 120px;
	}

	.col-info {
		width: 1%;
		text-align: right;
	}

	.num {
		text-align: right;
	}

	.nowrap {
		white-space: nowrap;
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
