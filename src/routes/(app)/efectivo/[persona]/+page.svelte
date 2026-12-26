<script lang="ts">
	import { resolve } from '$app/paths';
	import ActionMenu from '#lib/components/ActionMenu.svelte';
	import Button from '#lib/components/Button.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { addDays, getTodaysDate } from '#lib/datetime.ts';
	import CashStatementView from '../CashStatementView.svelte';
	import { getRecordHref } from '../record-href';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const employeeId = $derived(String(data.person.employeeId));
	const allows = $derived(data.statement.allows);
	const historyHref = $derived.by(() => {
		const today = getTodaysDate();
		const search = new URLSearchParams({
			persona: employeeId,
			desde: addDays(today, -29),
			hasta: today,
			volver: resolve('/(app)/efectivo/[persona]', { persona: employeeId })
		});
		return `${resolve('/(app)/entregas-de-efectivo')}?${search}`;
	});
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
				group: 'money',
				href: resolve('/(app)/efectivo/[persona]/cuadre', { persona: employeeId })
			},
			null === allows.history && {
				label: 'Ver entregas anteriores',
				icon: 'receipt',
				group: 'view',
				href: historyHref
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
