<script lang="ts">
	import Card from '#lib/components/Card.svelte';
	import { formatShortDay } from '#lib/datetime.ts';
	import { formatBalance, formatSignedPesos } from '#lib/format.ts';
	import { STATEMENT_LINE_LABELS } from '#lib/labels.ts';
	import type {
		CashStatement,
		StatementAnchor,
		StatementLine
	} from '#lib/server/services/cash-handovers.ts';

	interface Props {
		statement: CashStatement;
		name: string;
	}

	let { statement, name }: Props = $props();

	const subject = $derived(statement.isOwn ? 'Usted' : name);

	function anchorText(anchor: StatementAnchor): string {
		if ('COUNT' === anchor.kind) {
			return `cuadre del ${formatShortDay(anchor.date)}`;
		}
		const receiver = anchor.counterpart ?? 'la caja';
		return `después de su última entrega a ${receiver} · ${formatShortDay(anchor.date)}`;
	}

	const shownLines = $derived(
		statement.lines.filter(({ total, rows }) => 0 !== total || 0 < rows.length)
	);

	function lineAmount({ isOutgoing, total }: StatementLine): string {
		return formatBalance(isOutgoing ? -total : total);
	}
</script>

<Card>
	{#snippet head()}
		<b class="card-label">{statement.isOwn ? 'Su efectivo' : `Efectivo de ${name}`}</b>
	{/snippet}
	<p class="meta anchor">
		{#if null === statement.anchor}
			{subject} nunca ha entregado efectivo.
		{:else}
			{anchorText(statement.anchor)}
		{/if}
	</p>

	<div class="line">
		<span>Inicio</span>
		<span class="nowrap">{formatBalance(statement.opening)}</span>
	</div>

	{#each shownLines as line (line.kind)}
		<div class="line">
			<span>{STATEMENT_LINE_LABELS[line.kind]}</span>
			<span class="nowrap">{lineAmount(line)}</span>
		</div>
		{#if 0 < line.rows.length}
			<ul class="rows">
				{#each line.rows as row (row.key)}
					<li class="row">
						<span class="row__text">
							<span>{row.text}</span>
							<small class="meta">
								{formatShortDay(row.date)}{row.isCorrection ? ' · corrección' : ''}
							</small>
						</span>
						<span class="nowrap">{formatSignedPesos(row.amount)}</span>
					</li>
				{/each}
			</ul>
		{/if}
	{/each}

	<div class="line line--total">
		<span>= Tiene</span>
		<b class="nowrap">{formatBalance(statement.closing)}</b>
	</div>
</Card>

<style>
	.card-label {
		font-size: var(--text-lg);
	}

	.anchor {
		margin: 0 0 var(--space-5);
	}

	.line {
		display: flex;
		gap: var(--space-5);
		justify-content: space-between;
		padding: var(--space-2) 0;
		font-variant-numeric: tabular-nums;
	}

	.line--total {
		padding-top: var(--space-3);
		margin-top: var(--space-2);
		font-weight: 700;
		border-top: var(--border-w-hair) solid var(--border-strong);
	}

	.rows {
		padding: 0 0 var(--space-2) var(--space-5);
		margin: 0;
		list-style: none;
	}

	.row {
		display: flex;
		gap: var(--space-5);
		justify-content: space-between;
		padding: var(--space-1) 0;
		font-variant-numeric: tabular-nums;
		color: var(--text-secondary);
	}

	.row__text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.nowrap {
		white-space: nowrap;
	}
</style>
