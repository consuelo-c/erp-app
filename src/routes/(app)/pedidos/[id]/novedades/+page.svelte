<!-- PROTOTYPE (#1378): three layouts of /pedidos/<id>/novedades, switched with ?variant=. -->
<script lang="ts">
	import { page } from '$app/state';
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import VariantA from './VariantA.svelte';
	import VariantB from './VariantB.svelte';
	import VariantC from './VariantC.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const VARIANTS = [
		{ key: 'A', name: 'Tarjetas apiladas' },
		{ key: 'B', name: 'Tabla editable' },
		{ key: 'C', name: 'Lista con edición por fila' }
	];
	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');
</script>

{#if 'B' === variant}
	<VariantB {data} />
{:else if 'C' === variant}
	<VariantC {data} />
{:else}
	<VariantA {data} />
{/if}

<PrototypeSwitcher variants={VARIANTS} current={variant} />
