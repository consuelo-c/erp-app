<script lang="ts">
	import { resolve } from '$app/paths';
	import ActionMenu, { type MenuAction } from '#lib/components/ActionMenu.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import { ROLE_REFUSED } from '#lib/allows.ts';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import { formatCivilDate, getWeekStart } from '#lib/datetime.ts';
	import NoteThread from '../../NoteThread.svelte';
	import DateForm from './DateForm.svelte';
	import EmployeeForm from '../EmployeeForm.svelte';
	import { createFormErrors, withBannerScroll } from '#lib/form-errors.svelte.ts';
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const employee = $derived(data.employee);
	const current = $derived(employee.employment.at(-1)!);
	const periods = $derived(employee.employment.toReversed());
	const hoursHref = $derived(
		resolve('/(app)/horas/empleado/[empleado]/[semana]/[dia]', {
			empleado: String(employee.id),
			semana: getWeekStart(data.today),
			dia: data.today
		})
	);
	const payrollHref = $derived(
		`${resolve('/(app)/nomina')}?${new URLSearchParams({ texto: employee.idNumber, desde: '', hasta: '' })}`
	);

	const loginHref = $derived(
		employee.login ? resolve('/(app)/logins/[id]', { id: String(employee.login.id) }) : null
	);
	const isLoginHandledByAdmin = $derived(
		ROLE_REFUSED === employee.allows.openLogin && true === employee.login?.isActive
	);
	const endBody = $derived(
		[
			`Cierra el período de ${employee.fullName} que empezó el ${formatCivilDate(current.start)}.`,
			isLoginHandledByAdmin ? 'Su login sigue activo: un administrador debe desactivarlo.' : null
		]
			.filter((sentence) => null !== sentence)
			.join(' ')
	);
	const loginRefusal = $derived('login' === form?.from ? form : null);
	const loginErrors = createFormErrors(() => loginRefusal);

	let endOpen = $state(false);
	let loginOpen = $state(false);
	let rehireOpen = $state(false);
	let isAddNoteOpen = $state(false);

	const menuActions: MenuAction[] = $derived([
		employee.isEmployed
			? {
					label: 'Terminar contrato',
					icon: 'user-x',
					group: 'danger',
					onclick: () => (endOpen = true)
				}
			: {
					label: 'Reingresar',
					icon: 'user-plus',
					group: 'edit',
					onclick: () => (rehireOpen = true)
				},
		{
			label: 'Agregar nota',
			icon: 'sticky-note',
			group: 'notes',
			onclick: () => (isAddNoteOpen = true)
		}
	]);

	const saveRefusal = $derived(form?.from ? null : form);

	const keepValues: SubmitFunction = () => {
		return ({ update }) => update({ reset: false });
	};

	const closeDialogs: SubmitFunction = ({ action }) => {
		const isTermination = '?/end' === action.search;
		const offersLoginDeactivation = null === employee.allows.deactivateLogin;
		return async ({ result, update }) => {
			await update();
			loginOpen = isTermination && 'success' === result.type && offersLoginDeactivation;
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
		<ScreenHeader title={employee.fullName} backHref={resolve('/(app)/personal')}>
			{#snippet actions()}
				<ActionMenu actions={menuActions} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	<nav class="links" aria-label="Ver de {employee.fullName}">
		<Button href={hoursHref} variant="outlined" size="sm">Horas</Button>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve() plus its query -->
		<Button href={payrollHref} variant="outlined" size="sm">Nómina</Button>
		{#if null === employee.allows.openLogin && loginHref}
			<Button href={loginHref} variant="outlined" size="sm">Login</Button>
		{/if}
	</nav>

	<UnsavedChangesGuard form="save" />

	<form
		id="deactivate-login"
		method="POST"
		action="?/deactivateLogin"
		novalidate
		use:enhance={withBannerScroll(() => async ({ update }) => {
			loginOpen = false;
			await update();
		})}
	>
		<FormBanner message={loginErrors.banner} />
	</form>

	<EmployeeForm id="save" action="?/save" {employee} form={saveRefusal} submit={keepValues} />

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

	<Modal bind:open={endOpen} title="Terminar contrato" body={endBody}>
		<DateForm
			id="end"
			action="?/end"
			label="Fecha de retiro"
			name="end"
			today={data.today}
			form={'end' === form?.from ? form : null}
			submit={closeDialogs}
		/>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (endOpen = false)}>Cancelar</Button>
			<Button type="submit" form="end">Terminar contrato</Button>
		{/snippet}
	</Modal>

	<Modal
		bind:open={loginOpen}
		title="¿Desactivar también el login {employee.login?.username}?"
		body="Nadie podrá entrar con este usuario. El login no se elimina."
	>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (loginOpen = false)}>
				Cancelar
			</Button>
			<Button type="submit" form="deactivate-login">Desactivar</Button>
		{/snippet}
	</Modal>

	<Modal
		bind:open={rehireOpen}
		title="Reingresar"
		body="Se agrega un período nuevo al historial de {employee.fullName}. No se crea otro empleado."
	>
		<DateForm
			id="rehire"
			action="?/rehire"
			label="Fecha de ingreso"
			name="start"
			today={data.today}
			form={'rehire' === form?.from ? form : null}
			submit={closeDialogs}
		/>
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
	.links {
		display: flex;
		gap: var(--space-5);
		margin-bottom: var(--space-8);
	}

	.links :global(.btn) {
		min-height: var(--tap-min);
	}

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
