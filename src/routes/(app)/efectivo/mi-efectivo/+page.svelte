<script lang="ts">
	import { resolve } from '$app/paths';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import CashStatementView from '../CashStatementView.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Mi efectivo · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Mi efectivo" backHref={resolve('/(app)/efectivo')} />
	{/snippet}

	<CashStatementView statement={data.statement} name="Usted" />
</Screen>
