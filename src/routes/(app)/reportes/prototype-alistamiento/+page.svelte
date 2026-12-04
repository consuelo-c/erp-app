<script lang="ts">
	// PROTOTYPE (#834), throwaway, never merged: three looks for the warehouse report, flipped with
	// `?variant=A|B|C` or ← →. Stub data, no load. Decided: orders by delivery date in
	// Desde–Hasta (default this week), not yet delivered; every product plus «Otro producto»; the
	// quantity needed only; each order's line Nº · client · day, linking to it; offline, the last range.
	import { page } from '$app/state';
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import PrototypeSwitcher from './PrototypeSwitcher.svelte';
	import { STUB_CAPTURED, STUB_FROM, STUB_TO } from './stub';
	import VariantA from './VariantA.svelte';
	import VariantB from './VariantB.svelte';
	import VariantC from './VariantC.svelte';
	import VariantD from './VariantD.svelte';

	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');
	const isOffline = $derived(page.url.searchParams.has('offline'));
</script>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Alistamiento" />
	{/snippet}

	{#if isOffline}
		<Notice tone="warning">Sin conexión · copia de las {STUB_CAPTURED}</Notice>
	{/if}

	<form class="dates" method="GET">
		<Field label="Desde" id="desde">
			<Input id="desde" name="desde" type="date" value={STUB_FROM} />
		</Field>
		<Field label="Hasta" id="hasta">
			<Input id="hasta" name="hasta" type="date" value={STUB_TO} />
		</Field>
	</form>

	{#if 'A' === variant}<VariantA />{/if}
	{#if 'B' === variant}<VariantB />{/if}
	{#if 'C' === variant}<VariantC />{/if}
	{#if 'D' === variant}<VariantD />{/if}
</Screen>

<PrototypeSwitcher
	variants={[
		{ key: 'A', name: 'Acordeón' },
		{ key: 'B', name: 'Lista abierta' },
		{ key: 'C', name: 'Por día' },
		{ key: 'D', name: 'Por día, lista abierta' }
	]}
/>

<style>
	.dates {
		display: flex;
		gap: var(--control-gap);
		margin: var(--space-6) 0;
	}

	.dates > :global(*) {
		flex: 1;
		min-width: 0;
	}
</style>
