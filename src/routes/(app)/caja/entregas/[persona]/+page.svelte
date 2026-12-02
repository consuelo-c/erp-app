<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge from '$lib/components/Badge.svelte';
	import Button from '$lib/components/Button.svelte';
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
		<ScreenHeader title={data.person.name} backHref={resolve('/(app)/caja/entregas')} />
	{/snippet}

	<CashStatementView statement={data.statement}>
		{#snippet status()}
			{#if 0 === data.statement.pending && 0 === data.statement.depositsHeld}
				<Badge tone="completed">Al día</Badge>
			{/if}
		{/snippet}
	</CashStatementView>

	<div class="screen__action">
		<Button
			variant="secondary"
			href="{resolve('/(app)/caja/entregas/registrar')}?{new URLSearchParams({
				persona: String(data.person.employeeId)
			})}"
		>
			Registrar entrega
		</Button>
	</div>
</Screen>
