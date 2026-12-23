<script lang="ts">
	// PROTOTYPE for #1204, throwaway: three phone layouts of the count sheet, switchable via ?variant=.
	import { page } from '$app/state';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import SearchInput from '#lib/components/SearchInput.svelte';
	import { fold } from '#lib/format.ts';
	import PrototypeSwitcher from './count-prototype/PrototypeSwitcher.svelte';
	import { createSheet } from './count-prototype/state.svelte';
	import VariantA from './count-prototype/VariantA.svelte';
	import VariantB from './count-prototype/VariantB.svelte';
	import VariantC from './count-prototype/VariantC.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// svelte-ignore state_referenced_locally
	const sheet = createSheet(data.products);
	let search = $state('');

	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');
	const products = $derived(
		sheet.products.filter((product) => fold(product.name).includes(fold(search)))
	);
</script>

<svelte:head>
	<title>Conteos · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Conteos" />
	{/snippet}

	<div class="search">
		<SearchInput
			placeholder="Buscar producto"
			aria-label="Buscar producto"
			bind:value={search}
			onclear={() => (search = '')}
		/>
	</div>

	{#key variant}
		{#if 'B' === variant}
			<VariantB {sheet} {products} />
		{:else if 'C' === variant}
			<VariantC {sheet} {products} />
		{:else}
			<VariantA {sheet} {products} />
		{/if}
	{/key}
</Screen>

<PrototypeSwitcher current={variant} bind:role={sheet.role} />

<style>
	.search {
		margin-bottom: var(--space-6);
	}
</style>
