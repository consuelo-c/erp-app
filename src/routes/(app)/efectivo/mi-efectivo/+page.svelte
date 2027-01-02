<!-- PROTOTYPE: three takes on the signed-in person's own cash statement. Throwaway. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Button from '#lib/components/Button.svelte';
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { formatLongDay, formatShortDay } from '#lib/datetime.ts';
	import { formatBalance, formatSignedPesos } from '#lib/format.ts';
	import { STATEMENT_LINE_LABELS } from '#lib/labels.ts';
	import type { StatementAnchor, StatementLine } from '#lib/server/services/cash-handovers.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');
	const statement = $derived(data.statement);
	const shownLines = $derived(
		statement.lines.filter(({ total, rows }) => 0 !== total || 0 < rows.length)
	);
	const allRows = $derived(
		shownLines.flatMap((line) => line.rows.map((row) => ({ ...row, kind: line.kind })))
	);
	const days = $derived.by(() => {
		const byDay = new Map<string, typeof allRows>();
		for (const row of allRows) {
			byDay.set(row.date, [...(byDay.get(row.date) ?? []), row]);
		}
		return [...byDay.entries()]
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([date, rows]) => ({
				date,
				rows,
				net: rows.reduce((sum, { amount }) => sum + amount, 0)
			}));
	});

	function anchorText(anchor: StatementAnchor): string {
		if ('COUNT' === anchor.kind) {
			return `cuadre del ${formatShortDay(anchor.date)}`;
		}
		const receiver = anchor.counterpart ?? 'la caja';
		return `después de su última entrega a ${receiver} · ${formatShortDay(anchor.date)}`;
	}

	function lineAmount({ isOutgoing, total }: StatementLine): string {
		return formatBalance(isOutgoing ? -total : total);
	}

	const sinceText = $derived(
		null === statement.anchor ? 'Nunca ha entregado efectivo.' : anchorText(statement.anchor)
	);
	const recordHref = $derived(resolve('/(app)/efectivo/recibir'));
</script>

<svelte:head>
	<title>Mi efectivo · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Mi efectivo" backHref={resolve('/(app)/efectivo')} />
	{/snippet}

	{#if 'A' === variant}
		<h2 class="section-title">Su efectivo</h2>
		<p class="meta anchor">{sinceText}</p>
		<ul class="detail-list statement">
			<li class="detail-list__row--plain">
				<span>Inicio</span>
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
	{:else if 'B' === variant}
		<section class="hero">
			<p class="meta">Tiene</p>
			<p class="hero__amount">{formatBalance(statement.closing)}</p>
			<p class="meta">Desde {sinceText}</p>
		</section>

		<div class="next">
			<p>Para dejar en cero, entregue este efectivo a quien lo recibe.</p>
			<Button href={recordHref}>Registrar entrega</Button>
		</div>

		<h2 class="section-title">De dónde viene</h2>
		<ul class="detail-list statement">
			<li class="detail-list__row--plain">
				<span>Inicio</span>
				<span class="nowrap">{formatBalance(statement.opening)}</span>
			</li>
			{#each shownLines as line (line.kind)}
				<li class="detail-list__row--plain">
					<span>{STATEMENT_LINE_LABELS[line.kind]}</span>
					<span class="nowrap">{lineAmount(line)}</span>
				</li>
			{/each}
		</ul>

		{#if 0 < allRows.length}
			<h2 class="section-title">Lo último</h2>
			<ul class="detail-list statement">
				{#each allRows.toReversed().slice(0, 3) as row (row.key)}
					<li class="detail-list__row--plain">
						<span class="row__text">
							<span>{row.text}</span>
							<small class="meta">{formatShortDay(row.date)}</small>
						</span>
						<span class="nowrap">{formatSignedPesos(row.amount)}</span>
					</li>
				{/each}
			</ul>
		{/if}
	{:else}
		<h2 class="section-title">Día por día</h2>
		<p class="meta anchor">{sinceText}</p>

		<ol class="timeline">
			<li class="timeline__day">
				<span class="timeline__head">
					<strong>Inicio</strong>
					<span class="nowrap">{formatBalance(statement.opening)}</span>
				</span>
			</li>
			{#each days as day (day.date)}
				<li class="timeline__day">
					<span class="timeline__head">
						<strong>{formatLongDay(day.date)}</strong>
						<span class="nowrap">{formatSignedPesos(day.net)}</span>
					</span>
					<ul class="rows">
						{#each day.rows as row (row.key)}
							<li class="row">
								<span class="row__text">
									<span>{row.text}</span>
									<small class="meta">
										{STATEMENT_LINE_LABELS[row.kind]}{row.isCorrection ? ' · corrección' : ''}
									</small>
								</span>
								<span class="nowrap">{formatSignedPesos(row.amount)}</span>
							</li>
						{/each}
					</ul>
				</li>
			{/each}
			<li class="timeline__day timeline__day--end">
				<span class="timeline__head">
					<strong>= Tiene</strong>
					<span class="nowrap">{formatBalance(statement.closing)}</span>
				</span>
			</li>
		</ol>
	{/if}
</Screen>

<PrototypeSwitcher
	current={variant}
	variants={[
		{ key: 'A', name: 'Estado de cuenta' },
		{ key: 'B', name: 'Cifra primero' },
		{ key: 'C', name: 'Día por día' }
	]}
/>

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

	.hero {
		padding: var(--space-10) 0;
		text-align: center;
	}

	.hero p {
		margin: 0;
	}

	.hero__amount {
		font: var(--type-total);
		font-size: var(--text-display);
		font-variant-numeric: tabular-nums;
		overflow-wrap: anywhere;
	}

	.next {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		margin-bottom: var(--space-10);
	}

	.next p {
		margin: 0;
	}

	.timeline {
		padding: 0;
		margin: 0;
		font-variant-numeric: tabular-nums;
		list-style: none;
	}

	.timeline__day {
		padding: var(--space-6) 0 var(--space-6) var(--space-8);
		border-left: 2px solid var(--line-soft);
	}

	.timeline__head {
		display: flex;
		gap: var(--space-5);
		justify-content: space-between;
	}

	.timeline__day--end {
		border-left-color: var(--ink);
	}
</style>
