<script lang="ts">
	import { resolve } from '$app/paths';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import HandoverForm from '../../../efectivo/HandoverForm.svelte';
	import type { PageProps } from './$types';

	// The manager or admin records an entrega, theirs or on a Sales rep's behalf.
	let { data, form }: PageProps = $props();

	const backHref = $derived(
		null === data.chosen
			? resolve('/(app)/caja/entregas')
			: `${resolve('/(app)/caja/entregas')}?${new URLSearchParams({ persona: data.chosen })}`
	);
</script>

<svelte:head>
	<title>Registrar entrega · Entregas de efectivo · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Registrar entrega" {backHref} />
	{/snippet}

	<HandoverForm
		givers={data.givers}
		receivers={data.receivers}
		defaultReceiver={data.defaultReceiver}
		chosenGiver={data.chosen}
		today={data.today}
		{form}
	/>
</Screen>
