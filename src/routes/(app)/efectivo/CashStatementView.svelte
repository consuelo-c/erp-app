<script lang="ts">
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

<h2 class="section-title">{statement.isOwn ? 'Mi efectivo' : `Efectivo de ${name}`}</h2>
<p class="meta anchor">
	{#if null === statement.anchor}
		{subject} nunca ha entregado efectivo.
	{:else}
		{anchorText(statement.anchor)}
	{/if}
</p>

<ul class="detail-list statement">
	<li class="detail-list__row--plain">
		<span>
			{null === statement.anchor
				? 'Inicio'
				: `Inicia el ${formatShortDay(statement.anchor.date)} con`}
		</span>
		<span class="nowrap">{formatBalance(statement.opening)}</span>
	</li>

	{#each shownLines as line (line.kind)}
		<li class="detail-list__row--plain">
			<span>{STATEMENT_LINE_LABELS[line.kind]}</span>
			<span class="nowrap">{lineAmount(line)}</span>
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
		</li>
	{/each}

	<li class="detail-list__row--strong">
		<span>= Tiene</span>
		<span class="nowrap">{formatBalance(statement.closing)}</span>
	</li>
</ul>

<style>
	.anchor {
		margin: 0 0 var(--space-5);
	}

	.statement {
		font-variant-numeric: tabular-nums;
	}

	.statement > li {
		flex-wrap: wrap;
	}

	.rows {
		flex: 0 0 100%;
		padding: 0 0 var(--space-2) var(--space-5);
		margin: 0;
		list-style: none;
	}

	.row {
		display: flex;
		gap: var(--space-5);
		justify-content: space-between;
		padding: var(--space-1) 0;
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
