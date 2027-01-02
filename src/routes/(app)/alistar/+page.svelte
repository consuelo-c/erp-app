<script lang="ts">
	import { resolve } from '$app/paths';
	import ListSearchForm from '#lib/components/ListSearchForm.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { formatInstant } from '#lib/datetime.ts';
	import { matchesEveryWord } from '#lib/format.ts';
	import { page } from '$app/state';
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import { MOCK_REPORT } from './mock.prototype.ts';
	import Variants from './Variants.prototype.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');
	const report = $derived(
		0 === data.report.totals.length || 'mock' === page.url.searchParams.get('datos')
			? MOCK_REPORT
			: data.report
	);

	const isTyped = (product: { name: string }): boolean => matchesEveryWord(product.name, data.text);
	const totals = $derived(report.totals.filter(isTyped));
	const days = $derived(
		report.days
			.map((day) => ({ ...day, products: day.products.filter(isTyped) }))
			.filter((day) => 0 < day.products.length)
	);

</script>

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
		<Variants {variant} {report} {totals} {days} />
	{/if}

	<PrototypeSwitcher
		variants={[
			{ key: 'A', name: 'Totales + Por día' },
			{ key: 'B', name: 'Solo Por día' },
			{ key: 'C', name: 'Solo Totales' },
			{ key: 'D', name: 'Totales con columna por día' }
		]}
		current={variant}
	/>
</Screen>

<style>
	p,
	h2,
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
</style>
