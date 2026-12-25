<script lang="ts">
	import { resolve } from '$app/paths';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import HandoverForm from '../HandoverForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const backHref = $derived(
		null === data.back
			? resolve('/(app)/efectivo')
			: resolve('/(app)/efectivo/[persona]', { persona: String(data.back) })
	);
</script>

<svelte:head>
	<title>Registrar entrega · Efectivo por entregar · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Registrar entrega" {backHref} />
	{/snippet}

	<HandoverForm
		givers={data.givers}
		giver={data.giver}
		receivers={data.receivers}
		defaultReceiver={data.defaultReceiver}
		depositsToReturn={data.depositsToReturn}
		back={data.back}
		latestCuadres={data.latestCuadres}
		today={data.today}
		cancelHref={backHref}
		{form}
	/>
</Screen>
