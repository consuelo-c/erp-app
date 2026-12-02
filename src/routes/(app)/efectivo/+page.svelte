<script lang="ts">
	import { resolve } from '$app/paths';
	import ActionMenu from '$lib/components/ActionMenu.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import CashStatementView from './CashStatementView.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Efectivo por entregar · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Efectivo por entregar">
			{#snippet actions()}
				<ActionMenu
					actions={[
						data.canReceive && {
							label: 'Recibir entrega',
							icon: 'wallet',
							href: resolve('/(app)/efectivo/recibir')
						}
					]}
				/>
			{/snippet}
		</ScreenHeader>
	{/snippet}

	<CashStatementView
		statement={data.statement}
		cardHint="Todo el efectivo que has recibido, sin los depósitos, menos lo que ya entregaste."
		depositsHint="Los depósitos en efectivo que tienes para devolver a los clientes."
		footnote="Las entregas las registra quien las recibe: un vendedor, el Gerente o el Administrador."
	/>
</Screen>
