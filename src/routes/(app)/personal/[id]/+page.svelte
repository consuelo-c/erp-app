<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import ActionMenu, { type MenuAction } from '$lib/components/ActionMenu.svelte';
	import Badge from '$lib/components/Badge.svelte';
	import Button from '$lib/components/Button.svelte';
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import UnsavedChangesGuard from '$lib/components/UnsavedChangesGuard.svelte';
	import { formatCivilDate } from '$lib/datetime';
	import NoteThread from '../../NoteThread.svelte';
	import EmployeeForm from '../EmployeeForm.svelte';
	import type { SubmitFunction } from '@sveltejs/kit';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const employee = $derived(data.employee);
	const current = $derived(employee.employment.at(-1)!);
	const periods = $derived(employee.employment.toReversed());

	let endOpen = $state(false);
	let rehireOpen = $state(false);
	let isAddNoteOpen = $state(false);

	const menuActions: MenuAction[] = $derived([
		employee.isEmployed
			? { label: 'Terminar contrato', icon: 'user-x', onclick: () => (endOpen = true) }
			: { label: 'Reingresar', icon: 'user-plus', onclick: () => (rehireOpen = true) },
		{ label: 'Agregar nota', icon: 'sticky-note', onclick: () => (isAddNoteOpen = true) }
	]);

	const errorOf = (name: string): string | undefined => form?.errors?.[name];

	const keepValues: SubmitFunction = () => {
		return ({ update }) => update({ reset: false });
	};

	const closeDialogs: SubmitFunction = () => {
		return async ({ result, update }) => {
			await update();
			const marksField =
				'failure' === result.type && 0 < Object.keys(result.data?.errors ?? {}).length;
			if (!marksField) {
				endOpen = false;
				rehireOpen = false;
			}
		};
	};
</script>

<svelte:head>
	<title>{employee.fullName} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title={employee.fullName} backHref={resolve('/personal')}>
			{#snippet actions()}
				<ActionMenu actions={menuActions} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	<UnsavedChangesGuard form="save" />

	<EmployeeForm id="save" action="?/save" {employee} {form} submit={keepValues} />

	<section class="periods">
		<div class="periods__head">
			<h2 class="section-title">Períodos de trabajo</h2>
			{#if !employee.isEmployed}
				<Badge>Retirado</Badge>
			{/if}
		</div>
		<ul class="periods__list">
			{#each periods as period (period.start)}
				<li>
					<strong>
						{formatCivilDate(period.start)} – {period.end ? formatCivilDate(period.end) : 'actual'}
					</strong>
					<p class="meta">{period.end ? 'Terminado' : 'Período actual'}</p>
				</li>
			{/each}
		</ul>
	</section>

	<form id="end" method="POST" action="?/end" use:enhance={closeDialogs} hidden></form>
	<Modal
		bind:open={endOpen}
		title="Terminar contrato"
		body="Cierra el período de {employee.fullName} que empezó el {formatCivilDate(current.start)}."
	>
		<Field label="Fecha de retiro" id="end_date" error={errorOf('end')}>
			<Input
				id="end_date"
				name="end"
				type="date"
				form="end"
				value={data.today}
				aria-invalid={undefined !== errorOf('end')}
				required
			/>
		</Field>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (endOpen = false)}>Cancelar</Button>
			<Button type="submit" form="end">Terminar contrato</Button>
		{/snippet}
	</Modal>

	<form id="rehire" method="POST" action="?/rehire" use:enhance={closeDialogs} hidden></form>
	<Modal
		bind:open={rehireOpen}
		title="Reingresar"
		body="Se agrega un período nuevo al historial de {employee.fullName}. No se crea otro empleado."
	>
		<Field label="Fecha de ingreso" id="rehire_date" error={errorOf('start')}>
			<Input
				id="rehire_date"
				name="start"
				type="date"
				form="rehire"
				value={data.today}
				aria-invalid={undefined !== errorOf('start')}
				required
			/>
		</Field>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (rehireOpen = false)}>
				Cancelar
			</Button>
			<Button type="submit" form="rehire">Reingresar</Button>
		{/snippet}
	</Modal>

	<NoteThread
		notes={employee.notes}
		bind:isAddOpen={isAddNoteOpen}
		addMessage={form?.addNoteMessage}
		changeMessage={form?.changeNoteMessage}
	/>

	<div class="screen__action">
		<Button type="submit" form="save">Guardar cambios</Button>
	</div>
</Screen>

<style>
	p {
		margin: 0;
	}

	.periods {
		margin-top: var(--section-gap);
	}

	.periods__head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.periods__list {
		padding: 0 0 0 var(--space-7);
		margin: 0 0 var(--space-8);
		list-style: none;
		border-left: var(--border-w) solid var(--border-default);
	}

	.periods__list li + li {
		margin-top: var(--space-5);
	}
</style>
