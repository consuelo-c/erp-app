<!-- PROTOTYPE: /efectivo listing variants for #1402, throwaway (prototype/* branch only). -->
<script lang="ts">
	import Badge from '#lib/components/Badge.svelte';
	import Card from '#lib/components/Card.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SortHeader from '#lib/components/SortHeader.svelte';
	import { formatCivilDate } from '#lib/datetime.ts';
	import { formatBalance, formatPesos } from '#lib/format.ts';
	import { receiver, total, type Row } from './mock.prototype.ts';

	let {
		rows,
		variant,
		sort,
		depositsToReturn
	}: {
		rows: Row[];
		variant: string;
		sort: { column: string; direction: 'asc' | 'desc' };
		depositsToReturn: number;
	} = $props();

	let openId = $state<number | null>(null);
	const toggle = (id: number) => (openId = openId === id ? null : id);

	const entregas = $derived(rows.filter((row) => 'entrega' === row.kind));
	const cuadres = $derived(rows.filter((row) => 'cuadre' === row.kind));
	const sums = $derived({
		amount: entregas.reduce((sum, row) => sum + row.amount, 0),
		deposits: entregas.reduce((sum, row) => sum + (row.deposits ?? 0), 0)
	});
	const difference = (row: Row) => (row.counted ?? 0) - (row.expected ?? 0);
	const COLS = 7;
</script>

{#snippet who(row: Row)}
	{#if 'cuadre' === row.kind}<Badge tone="info">Cuadre</Badge>{:else}{receiver(row)}{/if}
{/snippet}

{#snippet details(row: Row)}
	<dl class="details">
		{#if 'cuadre' === row.kind}
			<dt>Tiene</dt>
			<dd>{formatPesos(row.expected ?? 0)}</dd>
			<dt>Contado</dt>
			<dd>{formatPesos(row.counted ?? 0)}</dd>
			<dt>Diferencia</dt>
			<dd>{0 === difference(row) ? 'Sin diferencia' : formatBalance(difference(row))}</dd>
		{/if}
		{#if row.note}
			<dt>Nota</dt>
			<dd>{row.note}</dd>
		{/if}
		{#if row.orders.length}
			<dt>Depósitos de</dt>
			<dd>{row.orders.map((order) => `pedido #${order}`).join(' · ')}</dd>
		{/if}
		<dt>Registró</dt>
		<dd>{row.recordedBy} · {row.recordedAt}</dd>
	</dl>
{/snippet}

{#snippet infoButton(row: Row, card = false)}
	<button
		class={['info', card && 'info--card']}
		type="button"
		aria-expanded={openId === row.id}
		aria-label="Más información"
		onclick={() => toggle(row.id)}
	>
		<Icon name="info" />
	</button>
{/snippet}

{#snippet cards(list: Row[])}
	{#each list as row (row.id)}
		<Card>
			{#snippet head()}
				<b>{row.from} → {#if 'cuadre' === row.kind}<Badge tone="info">Cuadre</Badge>{:else}{receiver(row)}{/if}</b>
			{/snippet}
			<div class="card-body">
				<span class="secondary">{formatCivilDate(row.date)}</span>
				<b class="amount">{null === total(row) ? '—' : formatPesos(total(row) ?? 0)}</b>
			</div>
			{@render infoButton(row, true)}
			{#if openId === row.id}<div class="card-panel">{@render details(row)}</div>{/if}
		</Card>
	{/each}
{/snippet}

{#snippet headRow()}
	<tr>
		<SortHeader label="Fecha" column="date" active={sort} />
		<th>De</th>
		<th>A</th>
		<SortHeader label="Monto" column="amount" active={sort} isNumeric />
		<th class="num">Depósitos</th>
		<th class="num">Total</th>
		<th class="col-info"><span class="visually-hidden">Más</span></th>
	</tr>
{/snippet}

{#snippet bodyRow(row: Row)}
	<tr class={['row', 'cuadre' === row.kind && 'row--cuadre']}>
		<td class="nowrap">{formatCivilDate(row.date)}</td>
		<td>{row.from}</td>
		<td>{@render who(row)}</td>
		<td class="num nowrap">{'cuadre' === row.kind ? '—' : formatPesos(row.amount)}</td>
		<td class="num nowrap">{null === row.deposits ? '—' : formatPesos(row.deposits)}</td>
		<td class="num nowrap"><b>{null === total(row) ? '—' : formatPesos(total(row) ?? 0)}</b></td>
		<td class="col-info">{@render infoButton(row)}</td>
	</tr>
	{#if openId === row.id}
		<tr class="panel-row"><td colspan={COLS}>{@render details(row)}</td></tr>
	{/if}
{/snippet}

{#snippet footRow()}
	<tr class="foot">
		<th colspan="3" scope="row">Total del período</th>
		<td class="num nowrap"><b>{formatPesos(sums.amount)}</b></td>
		<td class="num nowrap"><b>{formatPesos(sums.deposits)}</b></td>
		<td class="num nowrap"><b>{formatPesos(sums.amount + sums.deposits)}</b></td>
		<td></td>
	</tr>
{/snippet}

{#snippet deposits()}
	<p class="deposits">
		<span>Depósitos por devolver (de todos los clientes)</span>
		<b class="nowrap">{formatPesos(depositsToReturn)}</b>
	</p>
{/snippet}

{#if 'A' === variant}
	<!-- A: the decided table, totals in the footer, deposits under it. -->
	<div class="phone-only">{@render cards(rows)}</div>
	<table class="table desktop-only">
		<thead>{@render headRow()}</thead>
		<tbody>
			{#each rows as row (row.id)}{@render bodyRow(row)}{/each}
		</tbody>
		<tfoot>{@render footRow()}</tfoot>
	</table>
	{@render deposits()}
{:else if 'B' === variant}
	<!-- B: totals as stat tiles on top; entregas and cuadres in two separate blocks. -->
	<div class="stat-grid">
		<div class="stat"><div class="stat__label">Monto</div><div class="stat__value">{formatPesos(sums.amount)}</div></div>
		<div class="stat"><div class="stat__label">Depósitos</div><div class="stat__value">{formatPesos(sums.deposits)}</div></div>
		<div class="stat"><div class="stat__label">Total</div><div class="stat__value">{formatPesos(sums.amount + sums.deposits)}</div></div>
		<div class="stat stat--company"><div class="stat__label">Depósitos por devolver</div><div class="stat__value">{formatPesos(depositsToReturn)}</div></div>
	</div>
	<h2 class="block-title">Entregas <span class="secondary">({entregas.length})</span></h2>
	<div class="phone-only">{@render cards(entregas)}</div>
	<table class="table desktop-only">
		<thead>{@render headRow()}</thead>
		<tbody>
			{#each entregas as row (row.id)}{@render bodyRow(row)}{/each}
		</tbody>
	</table>
	{#if cuadres.length}
		<h2 class="block-title">Cuadres <span class="secondary">({cuadres.length}, no suman)</span></h2>
		<div class="phone-only">{@render cards(cuadres)}</div>
		<table class="table table--cuadres desktop-only">
			<thead>{@render headRow()}</thead>
			<tbody>
				{#each cuadres as row (row.id)}{@render bodyRow(row)}{/each}
			</tbody>
		</table>
	{/if}
{:else}
	<!-- C: cuadres are full-width bands inside the table; totals as a strip above it. -->
	<div class="strip">
		<span>Monto <b>{formatPesos(sums.amount)}</b></span>
		<span>Depósitos <b>{formatPesos(sums.deposits)}</b></span>
		<span>Total <b>{formatPesos(sums.amount + sums.deposits)}</b></span>
	</div>
	<div class="phone-only">{@render cards(rows)}</div>
	<table class="table desktop-only">
		<thead>{@render headRow()}</thead>
		<tbody>
			{#each rows as row (row.id)}
				{#if 'cuadre' === row.kind}
					<tr class="band">
						<td colspan={COLS - 1}>
							<Badge tone="info">Cuadre</Badge>
							<b>{row.from}</b> · {formatCivilDate(row.date)} · Tiene {formatPesos(row.expected ?? 0)} ·
							{0 === difference(row) ? 'sin diferencia' : `diferencia ${formatBalance(difference(row))}`}
						</td>
						<td class="col-info">{@render infoButton(row)}</td>
					</tr>
					{#if openId === row.id}
						<tr class="panel-row"><td colspan={COLS}>{@render details(row)}</td></tr>
					{/if}
				{:else}
					{@render bodyRow(row)}
				{/if}
			{/each}
		</tbody>
	</table>
	{@render deposits()}
{/if}

<style>
	p {
		margin: 0;
	}

	.phone-only {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.desktop-only {
		display: none;
	}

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

	.info {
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

	.table {
		width: 100%;
		font-size: var(--text-base);
		border-collapse: collapse;
	}

	.table :global(th) {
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
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.table tbody tr.row:hover {
		background: var(--surface-highlight);
	}

	.table :global(th.num),
	.table :global(th.sort-header--numeric) {
		text-align: right;
	}

	.table--cuadres tbody tr {
		background: var(--surface-subtle);
	}

	.band td {
		background: var(--surface-subtle);
		border-top: var(--border-w-strong) solid var(--border-strong);
	}

	.foot th,
	.foot td {
		border-top: var(--border-w-strong) solid var(--border-strong);
		border-bottom: 0;
	}

	.panel-row td {
		padding: var(--space-5) var(--space-6) var(--space-6);
		background: var(--surface-subtle);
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

	.deposits {
		display: flex;
		gap: var(--space-5);
		justify-content: space-between;
		padding: var(--space-4) 0;
		color: var(--text-secondary);
		font-variant-numeric: tabular-nums;
	}

	.stat-grid {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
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

	.stat--company {
		border: var(--border-w) dashed var(--border-strong);
	}

	.stat__label {
		font-size: var(--text-label);
		color: var(--text-secondary);
	}

	.stat__value {
		font-weight: var(--weight-bold);
	}

	.block-title {
		margin: var(--space-8) 0 var(--space-3);
		font-size: var(--text-md);
	}

	.strip {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3) var(--space-8);
		padding: var(--space-4) var(--space-5);
		margin-bottom: var(--space-4);
		background: var(--surface-subtle);
		border-radius: var(--radius-input);
	}

	@container (width >= 1024px) {
		.phone-only {
			display: none;
		}

		.table.desktop-only {
			display: table;
		}

		.stat-grid {
			grid-template-columns: repeat(4, 1fr);
		}
	}
</style>
