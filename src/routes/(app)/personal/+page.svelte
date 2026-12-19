<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Badge from '#lib/components/Badge.svelte';
	import Card from '#lib/components/Card.svelte';
	import NotesMark from '#lib/components/NotesMark.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { formatCivilDate } from '#lib/datetime.ts';
	import { formatIdNumber } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Personal · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Personal">
			{#snippet actions()}
				<ListAction label="Nuevo empleado" href={resolve('/(app)/personal/nuevo')} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if page.url.searchParams.has('guardado')}
		<div class="saved"><Notice tone="success">Empleado guardado con éxito</Notice></div>
	{/if}

	{#each data.employees as employee (employee.id)}
		<Card
			href={resolve('/(app)/personal/[id]', { id: String(employee.id) })}
			dimmed={!employee.isEmployed}
		>
			{#snippet head()}
				<strong>{employee.fullName}</strong>
				{#if employee.hasNotes}<NotesMark />{/if}
			{/snippet}
			<p class="meta">CC {formatIdNumber(employee.idNumber)} · {employee.position}</p>
			{#if employee.isEmployed}
				<p>Desde {formatCivilDate(employee.employment.at(-1)!.start)}</p>
			{:else}
				<Badge>Retirado</Badge>
			{/if}
		</Card>
	{:else}
		<div class="empty">
			<p><strong>Aún no hay empleados</strong></p>
			<p class="meta">Crea el primero con Nuevo empleado.</p>
		</div>
	{/each}
</Screen>

<style>
	p {
		margin: 0;
	}

	.saved {
		margin-bottom: var(--space-5);
	}

	.empty {
		display: grid;
		place-content: center;
		height: 100%;
		text-align: center;
	}
</style>
