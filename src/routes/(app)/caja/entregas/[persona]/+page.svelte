<script lang="ts">
	import { resolve } from '$app/paths';
	import ActionMenu from '$lib/components/ActionMenu.svelte';
	import Badge from '$lib/components/Badge.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import CashStatementView from '../../../efectivo/CashStatementView.svelte';
	import type { PageProps } from './$types';

	// One person's «Efectivo por entregar» and «Depósitos en poder» as the manager reads them, and
	// where the cash they bring in is recorded.
	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.person.name} · Entregas de efectivo · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title={data.person.name} backHref={resolve('/(app)/caja/entregas')}>
			{#snippet actions()}
				<ActionMenu
					actions={[
						{
							label: 'Registrar entrega',
							icon: 'wallet',
							href: `${resolve('/(app)/caja/entregas/registrar')}?${new URLSearchParams({
								persona: String(data.person.employeeId)
							})}`
						}
					]}
				/>
			{/snippet}
		</ScreenHeader>
	{/snippet}

	<CashStatementView statement={data.statement}>
		{#snippet status()}
			{#if 0 === data.statement.pending && 0 === data.statement.depositsHeld}
				<Badge tone="completed">Al día</Badge>
			{/if}
		{/snippet}
	</CashStatementView>
</Screen>
