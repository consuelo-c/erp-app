<script lang="ts">
	import { resolve } from '$app/paths';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import {
		dayProgress,
		isDayTicked,
		isTotalTicked,
		keepCurrentTicks,
		toggleDay,
		toggleTotal,
		totalsProgress
	} from '#lib/alistar-ticks.ts';
	import { formatInstant, formatShortDay } from '#lib/datetime.ts';
	import { matchesEveryWord } from '#lib/format.ts';
	import { loadToReadyTicks, saveToReadyTicks } from '#lib/offline.ts';
	import { prefersReducedMotion } from 'svelte/motion';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const report = $derived(data.report);

	const byName = (first: { name: string }, second: { name: string }): number =>
		first.name.localeCompare(second.name, 'es');
	const isTyped = (product: { name: string }): boolean => matchesEveryWord(product.name, data.text);
	const totals = $derived(report.totals.filter(isTyped).toSorted(byName));
	const days = $derived(
		report.days
			.map((day) => ({ ...day, products: day.products.filter(isTyped).toSorted(byName) }))
			.filter((day) => 0 < day.products.length)
	);

	let ticks = $derived(keepCurrentTicks(new Set(loadToReadyTicks(report.from, report.to)), report));

	function save(next: Set<string>) {
		ticks = next;
		saveToReadyTicks(report.from, report.to, [...next]);
	}

	const totalsDone = $derived(totalsProgress(ticks, report));
	const daysDone = $derived(dayProgress(ticks, report));

	function jump(event: MouseEvent, id: string) {
		event.preventDefault();
		document
			.getElementById(id)
			?.scrollIntoView({ behavior: prefersReducedMotion.current ? 'instant' : 'smooth' });
	}
</script>

{#snippet line(name: string, qty: number, isTicked: boolean, ontoggle: () => void)}
	<li>
		<button
			type="button"
			class="line"
			class:is-ticked={isTicked}
			aria-pressed={isTicked}
			onclick={ontoggle}
		>
			<span class="line__check" aria-hidden="true">{isTicked ? '✓' : ''}</span>
			<span class="line__name">{name}</span>
			<span class="line__qty">{qty}</span>
		</button>
	</li>
{/snippet}

<svelte:head>
	<title>Alistar · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Alistar" />
	{/snippet}

	{#if null !== data.capturedAt}
		<div class="offline">
			<Notice tone="warning">Sin conexión · Datos del {formatInstant(data.capturedAt)}</Notice>
		</div>
	{/if}

	<ListSearchForm
		clearHref={resolve('/(app)/alistar')}
		dates={{ from: report.from, to: report.to, isRequired: true }}
		text={{ label: 'Producto', value: data.text }}
	/>

	{#if 0 === report.totals.length}
		<p class="meta none">No hay productos por alistar en estas fechas.</p>
	{:else if 0 === totals.length}
		<p class="meta none">Ningún producto coincide con la búsqueda.</p>
	{:else}
		<nav class="jump" aria-label="Secciones">
			<a class="jump__link tap-link" href="#totales" onclick={(event) => jump(event, 'totales')}>
				Totales
			</a>
			<a class="jump__link tap-link" href="#por-dia" onclick={(event) => jump(event, 'por-dia')}>
				Por día
			</a>
		</nav>

		<section id="totales">
			<h2 class="section-title">Totales</h2>
			<p class="progress meta">{totalsDone.done} de {totalsDone.all} listos</p>
			<p class="hint meta">Marcar un total marca ese producto en todos los días.</p>
			<ul class="lines">
				{#each totals as product (product.key)}
					{@render line(product.name, product.qty, isTotalTicked(ticks, report, product.key), () =>
						save(toggleTotal(ticks, report, product.key))
					)}
				{/each}
			</ul>
		</section>

		<section id="por-dia">
			<h2 class="section-title">Por día</h2>
			<p class="progress meta">{daysDone.done} de {daysDone.all} listos</p>
			{#each days as day (day.date)}
				<h3 class="day-title">{formatShortDay(day.date)}</h3>
				<ul class="lines">
					{#each day.products as product (product.key)}
						{@render line(product.name, product.qty, isDayTicked(ticks, day.date, product), () =>
							save(toggleDay(ticks, report, { date: day.date, key: product.key }))
						)}
					{/each}
				</ul>
			{/each}
		</section>
	{/if}
</Screen>

<style>
	p,
	h2,
	h3,
	ul {
		padding: 0;
		margin: 0;
	}

	ul {
		list-style: none;
	}

	.offline {
		margin-bottom: var(--space-7);
	}

	.none {
		padding-top: var(--space-14);
		text-align: center;
	}

	.jump {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-5);
		margin: var(--space-5) 0 var(--space-6);
	}

	.jump__link {
		justify-content: center;
		min-height: var(--tap-min);
		font-weight: var(--weight-semibold);
	}

	section {
		scroll-margin-top: var(--space-7);
	}

	#por-dia {
		margin-top: var(--space-10);
	}

	.section-title {
		font-size: var(--text-3xl);
		font-weight: var(--weight-bold);
	}

	.day-title {
		padding: var(--space-7) 0 var(--space-3);
		font-size: var(--text-xl);
		font-weight: var(--weight-bold);
	}

	.progress {
		margin: var(--space-6) 0 var(--space-3);
		font-weight: var(--weight-semibold);
	}

	.hint {
		margin-bottom: var(--space-4);
		font-size: var(--text-sm);
	}

	.line {
		display: grid;
		grid-template-columns: 24px minmax(0, 1fr) auto;
		gap: var(--space-4);
		align-items: center;
		width: 100%;
		min-height: var(--tap-min);
		padding: var(--space-4) 0;
		font: inherit;
		font-size: 16px;
		color: inherit;
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.line__name {
		overflow-wrap: anywhere;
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
	.is-ticked .line__qty {
		color: var(--text-secondary);
		text-decoration: line-through;
	}

	.is-ticked .line__check {
		color: var(--surface-card);
		background: var(--border-strong);
	}
</style>
