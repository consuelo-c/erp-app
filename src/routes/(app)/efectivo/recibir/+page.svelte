<script lang="ts">
	import { resolve } from '$app/paths';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import HandoverForm from '../HandoverForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Recibir entrega · Efectivo por entregar · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Recibir entrega" backHref={resolve('/(app)/efectivo')} />
	{/snippet}

	<HandoverForm givers={data.givers} today={data.today} {form} />
</Screen>
