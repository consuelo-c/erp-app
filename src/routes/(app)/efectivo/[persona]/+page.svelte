<script lang="ts">
	import { resolve } from '$app/paths';
	import ActionMenu from '$lib/components/ActionMenu.svelte';
	import Button from '$lib/components/Button.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import CashStatementView from '../CashStatementView.svelte';
	import { getRecordHref } from '../record-href';
	import type { PageProps } from './$types';

	// One person's envelope, the same for every role, and where the cash they bring in is recorded.
	// The drawer's «Cuadrar» and «Ver entregas anteriores», the Efectivo report filtered by the person,
	// are in the «…» menu.
	let { data }: PageProps = $props();

	const employeeId = $derived(String(data.person.employeeId));
	const allows = $derived(data.statement.allows);
	const hasMenu = $derived(null === allows.count || null === allows.history);
</script>

<svelte:head>
	<title>{data.person.name} · Efectivo por entregar · Banquetes Consuelo C</title>
</svelte:head>

{#snippet menu()}
	<ActionMenu
		actions={[
			null === allows.count && {
				label: 'Cuadrar',
				icon: 'wallet',
				href: resolve('/(app)/efectivo/[persona]/cuadre', { persona: employeeId })
			},
			null === allows.history && {
				label: 'Ver entregas anteriores',
				icon: 'receipt',
				href: `${resolve('/(app)/reportes/efectivo')}?${new URLSearchParams({ persona: employeeId })}`
			}
		]}
	/>
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader
			title={data.person.name}
			backHref={resolve('/(app)/efectivo')}
			actions={hasMenu ? menu : undefined}
		/>
	{/snippet}

	<CashStatementView statement={data.statement} name={data.person.name} />

	{#if null === data.statement.allows.record}
		<div class="screen__action">
			<Button href={getRecordHref(data.statement)}>Registrar entrega</Button>
		</div>
	{/if}
</Screen>
