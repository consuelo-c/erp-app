<script lang="ts">
	import { resolve } from '$app/paths';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import HoursView from './HoursView.svelte';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	function href({ semana, dia }: { semana: string; dia: string }): string {
		return resolve('/(app)/horas/[semana]/[dia]', { semana, dia });
	}
</script>

<svelte:head>
	<title>Mi semana · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Mi semana" />
	{/snippet}

	{#if null === data.hours}
		<Notice tone="info">Tu usuario no está vinculado a un empleado</Notice>
	{:else}
		<HoursView
			hours={data.hours}
			today={data.today}
			{href}
			employeeName={data.hours.employeeName}
			{form}
		/>
	{/if}
</Screen>
