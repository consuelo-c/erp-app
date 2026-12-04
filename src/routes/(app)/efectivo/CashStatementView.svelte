<script lang="ts">
	import { resolve } from '$app/paths';
	import Card from '$lib/components/Card.svelte';
	import { formatShortDay } from '$lib/datetime';
	import { formatBalance, formatPesos, formatSignedPesos } from '$lib/format';
	import { STATEMENT_LINE_LABELS } from '$lib/labels';
	import type {
		CashStatement,
		StatementAnchor,
		StatementLine
	} from '$lib/server/services/cash-handovers';

	// A person's envelope, the same whoever reads it: what they were left with at their latest
	// entrega or cuadre, each line since with its rows, and «Tiene»; then the company's «Depósitos
	// por devolver» as guidance, and for the drawer the report of earlier entregas.
	interface Props {
		statement: CashStatement;
		name: string;
	}

	let { statement, name }: Props = $props();

	// «Usted» on one's own page.
	const subject = $derived(statement.isOwn ? 'Usted' : name);

	function anchorText(anchor: StatementAnchor): string {
		if ('COUNT' === anchor.kind) {
			return `cuadre del ${formatShortDay(anchor.date)}`;
		}
		const receiver = anchor.counterpart ?? 'la caja';
		return `después de su última entrega a ${receiver} · ${formatShortDay(anchor.date)}`;
	}

	// The label carries the sign, so an outgoing line shows what it took.
	function lineAmount({ kind, total }: StatementLine): string {
		const isOutgoing = 'DEPOSITS_RETURNED' === kind || 'EXPENSES' === kind;
		return formatBalance(isOutgoing ? -total : total);
	}

	const historyHref = $derived(
		`${resolve('/(app)/reportes/efectivo')}?${new URLSearchParams({ persona: String(statement.employeeId) })}`
	);
</script>

<Card>
	{#snippet head()}
		<b class="card-label">{subject} quedó con {formatBalance(statement.opening)}</b>
	{/snippet}
	<p class="meta anchor">
		{#if null === statement.anchor}
			{subject} nunca ha entregado efectivo.
		{:else}
			{anchorText(statement.anchor)}
		{/if}
	</p>

	{#each statement.lines as line (line.kind)}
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
							<small class="meta"
								>{formatShortDay(row.date)}{row.isCorrection ? ' · corrección' : ''}</small
							>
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

<div class="deposits">
	<div class="line">
		<span>Depósitos por devolver</span>
		<b class="nowrap">{formatPesos(statement.depositsToReturn)}</b>
	</div>
	<p class="meta">Los depósitos en efectivo que la empresa debe devolver a sus clientes.</p>
</div>

{#if null === statement.allows.history}
	<p>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- historyHref builds it with resolve() -->
		<a href={historyHref}>Ver entregas anteriores</a>
	</p>
{/if}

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

	.deposits {
		margin: var(--space-8) 0;
	}

	.deposits p {
		margin: 0;
	}

	.nowrap {
		white-space: nowrap;
	}
</style>
