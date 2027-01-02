<!--
	PROTOTYPE (#1406), never merged: four structures for Alistar on the existing /alistar route,
	switchable with ?variant=A|B|C|D. Ticks live in localStorage directly (the real build goes through offline.ts).
	A Totales + Por día · B Only Por día · C Only Totales · D Totales with a column per day.
-->
<script lang="ts">
	import { formatShortDay } from '#lib/datetime.ts';
	import type { ProductsToReady } from '#lib/server/services/reports.ts';
	import { prefersReducedMotion } from 'svelte/motion';

	interface Props {
		variant: string;
		report: ProductsToReady;
		totals: ProductsToReady['totals'];
		days: ProductsToReady['days'];
	}

	let { variant, report, totals, days }: Props = $props();

	const STORAGE_KEY = 'prototype-alistar-ticks';
	const range = $derived(`${report.from}..${report.to}`);

	let ticks = $state(new Set<string>());

	$effect(() => {
		const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
		ticks = new Set(saved?.range === range ? saved.ticks : []);
	});

	function save(next: Set<string>) {
		ticks = next;
		localStorage.setItem(STORAGE_KEY, JSON.stringify({ range, ticks: [...next] }));
	}

	const tickId = (scope: string, key: string, qty: number) => `${scope}|${key}|${qty}`;

	function dayLines(key: string) {
		return days.flatMap((day) =>
			day.products
				.filter((product) => product.key === key)
				.map((product) => tickId(day.date, key, product.qty))
		);
	}

	function isDayTicked(date: string, key: string, qty: number): boolean {
		return ticks.has(tickId(date, key, qty));
	}

	function isTotalTicked(key: string, qty: number): boolean {
		const lines = dayLines(key);
		return (
			ticks.has(tickId('total', key, qty)) ||
			(0 < lines.length && lines.every((line) => ticks.has(line)))
		);
	}

	function toggleDay(date: string, key: string, qty: number) {
		const next = new Set(ticks);
		const id = tickId(date, key, qty);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		for (const total of totals.filter((product) => product.key === key)) {
			next.delete(tickId('total', key, total.qty));
		}
		save(next);
	}

	function toggleTotal(key: string, qty: number) {
		const next = new Set(ticks);
		const lines = dayLines(key);
		if (isTotalTicked(key, qty)) {
			next.delete(tickId('total', key, qty));
			for (const line of lines) next.delete(line);
		} else {
			next.add(tickId('total', key, qty));
			for (const line of lines) next.add(line);
		}
		save(next);
	}

	const tickedTotals = $derived(totals.filter((product) => isTotalTicked(product.key, product.qty)));

	function qtyOn(date: string, key: string): number | null {
		return (
			days.find((day) => day.date === date)?.products.find((product) => product.key === key)
				?.qty ?? null
		);
	}

	function jump(event: MouseEvent, id: string) {
		event.preventDefault();
		document
			.getElementById(id)
			?.scrollIntoView({ behavior: prefersReducedMotion.current ? 'instant' : 'smooth' });
	}
</script>

{#snippet line(name: string, qty: number, isTicked: boolean, ontoggle: () => void)}
	<li>
		<button type="button" class="line" class:is-ticked={isTicked} aria-pressed={isTicked} onclick={ontoggle}>
			<span class="line__check" aria-hidden="true">{isTicked ? '✓' : ''}</span>
			<span class="line__name">{name}</span>
			<span class="line__qty">{qty}</span>
		</button>
	</li>
{/snippet}

{#snippet progress(done: number, all: number)}
	<p class="progress meta">{done} de {all} listos</p>
{/snippet}

{#snippet totalsList()}
	<ul class="lines">
		{#each totals as product (product.key)}
			{@render line(product.name, product.qty, isTotalTicked(product.key, product.qty), () =>
				toggleTotal(product.key, product.qty)
			)}
		{/each}
	</ul>
{/snippet}

{#snippet dayList(day: ProductsToReady['days'][number])}
	<ul class="lines">
		{#each day.products as product (product.key)}
			{@render line(product.name, product.qty, isDayTicked(day.date, product.key, product.qty), () =>
				toggleDay(day.date, product.key, product.qty)
			)}
		{/each}
	</ul>
{/snippet}

{#if 'A' === variant}
	<nav class="jump" aria-label="Secciones">
		<a class="jump__link button-face" href="#totales" onclick={(event) => jump(event, 'totales')}>
			Totales
		</a>
		<a class="jump__link button-face" href="#por-dia" onclick={(event) => jump(event, 'por-dia')}>
			Por día
		</a>
	</nav>
	<section id="totales">
		<h2 class="section-title">Totales</h2>
		{@render progress(tickedTotals.length, totals.length)}
		<p class="hint meta">Marcar un total marca ese producto en todos los días.</p>
		{@render totalsList()}
	</section>
	<section id="por-dia">
		<h2 class="section-title">Por día</h2>
		{#each days as day (day.date)}
			<h3 class="day-title">{formatShortDay(day.date)}</h3>
			{@render dayList(day)}
		{/each}
	</section>
{:else if 'B' === variant}
	{#each days as day (day.date)}
		{@const done = day.products.filter((product) => isDayTicked(day.date, product.key, product.qty))}
		<section class="day">
			<h2 class="day-title day-title--sticky">
				{formatShortDay(day.date)}
				<span class="meta">· {done.length} de {day.products.length} listos</span>
			</h2>
			{@render dayList(day)}
		</section>
	{/each}
{:else if 'C' === variant}
	{@render progress(tickedTotals.length, totals.length)}
	{@render totalsList()}
	<p class="hint meta footer-hint">Para ver un solo día, elige esa fecha en «Desde» y «Hasta».</p>
{:else}
	{@render progress(tickedTotals.length, totals.length)}
	<p class="hint meta">
		Toca el nombre para marcar el producto en todos los días, o una cantidad para marcar solo ese
		día.
	</p>
	<div class="grid-scroll">
		<table class="grid">
			<thead>
				<tr>
					<th scope="col" class="grid__name">Producto</th>
					<th scope="col" class="grid__num">Total</th>
					{#each days as day (day.date)}
						<th scope="col" class="grid__num">{formatShortDay(day.date)}</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each totals as product (product.key)}
					{@const isTicked = isTotalTicked(product.key, product.qty)}
					<tr class:is-ticked={isTicked}>
						<th scope="row" class="grid__name">
							<button
								type="button"
								class="cell"
								aria-pressed={isTicked}
								onclick={() => toggleTotal(product.key, product.qty)}
							>
								<span class="line__check" aria-hidden="true">{isTicked ? '✓' : ''}</span>
								{product.name}
							</button>
						</th>
						<td class="grid__num grid__total">{product.qty}</td>
						{#each days as day (day.date)}
							{@const qty = qtyOn(day.date, product.key)}
							<td class="grid__num">
								{#if null === qty}
									<span class="meta" aria-label="Nada">·</span>
								{:else}
									{@const isDay = isDayTicked(day.date, product.key, qty)}
									<button
										type="button"
										class="cell cell--qty"
										class:is-ticked={isDay}
										aria-pressed={isDay}
										onclick={() => toggleDay(day.date, product.key, qty)}
									>
										{qty}
									</button>
								{/if}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/if}

<style>
	ul,
	p,
	h2,
	h3 {
		padding: 0;
		margin: 0;
	}

	ul {
		list-style: none;
	}

	.jump {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-5);
		max-width: 360px;
		margin: var(--space-7) 0 var(--space-8);
	}

	.jump__link {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: var(--tap-min);
		font-weight: var(--weight-semibold);
		text-decoration: none;
	}

	section {
		scroll-margin-top: var(--space-7);
	}

	#por-dia {
		margin-top: var(--space-10);
	}

	.section-title {
		font-size: var(--text-lg);
		font-weight: var(--weight-bold);
	}

	.day-title {
		padding: var(--space-6) 0 var(--space-3);
		font-size: var(--text-md);
		font-weight: var(--weight-bold);
	}

	.day-title--sticky {
		position: sticky;
		top: 0;
		z-index: 1;
		background: var(--surface-page);
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.progress {
		margin: var(--space-6) 0 var(--space-3);
		font-weight: var(--weight-semibold);
	}

	.hint {
		margin-bottom: var(--space-4);
		font-size: var(--text-sm);
	}

	.footer-hint {
		margin-top: var(--space-7);
	}

	.line {
		display: grid;
		grid-template-columns: 24px 1fr auto;
		gap: var(--space-4);
		align-items: center;
		width: 100%;
		min-height: 56px;
		padding: var(--space-4) 0;
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.line__check {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		font-size: var(--text-sm);
		border: 2px solid var(--border-strong);
		border-radius: 6px;
	}

	.line__qty {
		font-size: var(--text-2xl);
		font-variant-numeric: tabular-nums;
	}

	.is-ticked .line__name,
	.is-ticked .line__qty,
	tr.is-ticked .cell,
	tr.is-ticked .grid__total,
	.cell--qty.is-ticked {
		color: var(--text-secondary);
		text-decoration: line-through;
	}

	.is-ticked .line__check,
	tr.is-ticked .line__check {
		color: #fff;
		background: var(--success-fg);
		border-color: var(--success-fg);
	}

	.grid-scroll {
		overflow-x: auto;
	}

	.grid {
		min-width: 100%;
		border-collapse: collapse;
	}

	.grid th,
	.grid td {
		padding: 0 var(--space-3);
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.grid thead th {
		padding-block: var(--space-4);
		font-size: var(--text-sm);
		color: var(--text-secondary);
		white-space: nowrap;
	}

	.grid__name {
		position: sticky;
		left: 0;
		z-index: 1;
		min-width: 150px;
		text-align: left;
		background: var(--surface-page);
	}

	.grid__num {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.grid__total {
		font-size: var(--text-xl);
		font-weight: var(--weight-bold);
	}

	.cell {
		display: flex;
		gap: var(--space-3);
		align-items: center;
		width: 100%;
		min-height: 56px;
		font: inherit;
		font-weight: var(--weight-regular, 400);
		color: inherit;
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.cell--qty {
		justify-content: flex-end;
		min-width: 48px;
		font-size: var(--text-lg);
	}
</style>
