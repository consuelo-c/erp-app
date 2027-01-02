<script lang="ts">
	import { resolve } from '$app/paths';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import HandoverForm from '../HandoverForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const backHref = $derived(data.back ?? resolve('/(app)/efectivo'));
</script>

<svelte:head>
	<title>Recibir efectivo · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Recibir efectivo" {backHref} />
	{/snippet}

	<HandoverForm
		givers={data.givers}
		giver={data.giver}
		receivers={data.receivers}
		defaultReceiver={data.defaultReceiver}
		back={data.back}
		statement={data.statement}
		latestCuadres={data.latestCuadres}
		today={data.today}
		cancelHref={backHref}
		{form}
	/>
</Screen>
