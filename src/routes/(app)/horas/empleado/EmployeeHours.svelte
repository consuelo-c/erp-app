<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Field from '#lib/components/Field.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import { getWeekStart } from '#lib/datetime.ts';
	import HoursView from '../HoursView.svelte';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	function href({ semana, dia }: { semana: string; dia: string }): string {
		return resolve('/(app)/horas/empleado/[empleado]/[semana]/[dia]', {
			empleado: String(data.hours?.employeeId),
			semana,
			dia
		});
	}

	async function choose(empleado: string): Promise<void> {
		await goto(
			resolve('/(app)/horas/empleado/[empleado]/[semana]/[dia]', {
				empleado,
				semana: getWeekStart(data.today),
				dia: data.today
			})
		);
	}
</script>

<svelte:head>
	<title>Horas de un empleado · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Horas" />
	{/snippet}

	{#if null === data.hours}
		<Notice tone="info">Todavía no hay empleados</Notice>
	{:else}
		<div class="selector">
			<Field label="Empleado" id="empleado">
				<Select
					id="empleado"
					value={String(data.hours.employeeId)}
					onchange={(event) => choose(event.currentTarget.value)}
				>
					{#each data.employees as employee (employee.id)}
						<option value={String(employee.id)}>
							{employee.fullName} — {employee.position}{employee.isEmployed ? '' : ' (retirado)'}
						</option>
					{/each}
				</Select>
			</Field>
		</div>
		<HoursView
			hours={data.hours}
			today={data.today}
			{href}
			employeeId={data.hours.employeeId}
			{form}
		/>
	{/if}
</Screen>

<style>
	.selector {
		margin-bottom: var(--section-gap);
	}

	.selector :global(.select) {
		font-weight: var(--weight-bold);
	}
</style>
