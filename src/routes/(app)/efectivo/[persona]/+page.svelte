<script lang="ts">
	import { resolve } from '$app/paths';
	import Button from '$lib/components/Button.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import CashStatementView from '../CashStatementView.svelte';
	import type { PageProps } from './$types';

	// One person's «Efectivo por entregar» and «Depósitos de clientes», the same for every role, and
	// where the cash they bring in is recorded.
	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.person.name} · Efectivo por entregar · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title={data.person.name} backHref={resolve('/(app)/efectivo')} />
	{/snippet}

	<CashStatementView statement={data.statement} />

	{#if null !== data.recordHref}
		<div class="screen__action">
			<Button href={data.recordHref}>Registrar entrega</Button>
		</div>
	{/if}
</Screen>
