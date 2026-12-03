<script lang="ts">
	import { resolve } from '$app/paths';
	import Button from '$lib/components/Button.svelte';
	import PrototypeSwitcher from '$lib/components/PrototypeSwitcher.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import CashStatementView from '../CashStatementView.svelte';
	import { getRecordHref } from '../record-href';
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

	<CashStatementView statement={data.statement} variant={data.variant ?? undefined} />

	{#if null === data.statement.allows.record}
		<div class="screen__action">
			<Button href={getRecordHref(data.statement)}>Registrar entrega</Button>
		</div>
	{/if}
	{#if null !== data.variant}<PrototypeSwitcher
			variants={{
				hint: 'Hint text',
				breakdown: 'Breakdown line',
				subtotals: 'Section subtotals',
				ledger: 'Running balance'
			}}
		/>{/if}
</Screen>
