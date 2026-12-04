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
	// The drawer's «Cuadrar» is in the «…» menu.
	let { data }: PageProps = $props();

	const employeeId = $derived(String(data.person.employeeId));
</script>

<svelte:head>
	<title>{data.person.name} · Efectivo por entregar · Banquetes Consuelo C</title>
</svelte:head>

{#snippet countMenu()}
	<ActionMenu
		actions={[
			{
				label: 'Cuadrar',
				icon: 'wallet',
				href: resolve('/(app)/efectivo/[persona]/cuadre', { persona: employeeId })
			}
		]}
	/>
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader
			title={data.person.name}
			backHref={resolve('/(app)/efectivo')}
			actions={null === data.statement.allows.count ? countMenu : undefined}
		/>
	{/snippet}

	<CashStatementView statement={data.statement} name={data.person.name} />

	{#if null === data.statement.allows.record}
		<div class="screen__action">
			<Button href={getRecordHref(data.statement)}>Registrar entrega</Button>
		</div>
	{/if}
</Screen>
