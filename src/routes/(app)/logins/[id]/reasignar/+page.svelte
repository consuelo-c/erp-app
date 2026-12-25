<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import Input from '#lib/components/Input.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import type { SubmitFunction } from '$app/forms';
	import Facts from '../../Facts.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const login = $derived(data.login);
	const current = $derived(login.employee?.fullName ?? null);

	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const errorOf = errors.of;

	let employeeId = $state('');
	let confirmOpen = $state(false);

	const next = $derived(
		data.employees.find((employee) => String(employee.id) === employeeId)?.fullName ?? null
	);
	const confirmation = $derived(
		`El login pasa de ${current ?? 'ningún empleado'} a ${next ?? 'ningún empleado'} con la contraseña nueva. ` +
			(current
				? `Se cierran todas las sesiones abiertas de ${current}.`
				: 'Se cierran todas sus sesiones abiertas.')
	);

	function askToConfirm() {
		confirmOpen = true;
	}

	const closeDialog: SubmitFunction = () => {
		return async ({ update }) => {
			await update();
			confirmOpen = false;
		};
	};
</script>

<svelte:head>
	<title>Reasignar login · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader
			title="Reasignar login"
			backHref={resolve('/(app)/logins/[id]', { id: String(login.id) })}
		/>
	{/snippet}

	<UnsavedChangesGuard form="reassign" />

	<Facts
		rows={[
			['Login', login.username],
			['Empleado actual', current ?? 'Sin empleado']
		]}
	/>

	<form
		id="reassign"
		class="form-stack"
		method="POST"
		novalidate
		use:enhance={withBannerScroll(closeDialog)}
	>
		<FormBanner message={errors.banner} />
		<Field label="Nuevo empleado" id="employee_id" error={errorOf('employee_id')}>
			<Select
				id="employee_id"
				name="employee_id"
				bind:value={employeeId}
				aria-invalid={undefined !== errorOf('employee_id')}
			>
				<option value="">Sin empleado</option>
				{#each data.employees as employee (employee.id)}
					<option value={String(employee.id)}>{employee.fullName}</option>
				{/each}
			</Select>
		</Field>
		<Field label="Nueva contraseña" id="password" error={errorOf('password')}>
			<Input
				id="password"
				name="password"
				type="password"
				aria-invalid={undefined !== errorOf('password')}
				autocomplete="new-password"
				minlength={8}
				required
			/>
		</Field>
	</form>

	<Modal bind:open={confirmOpen} title="¿Reasignar el login {login.username}?" body={confirmation}>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (confirmOpen = false)}>
				Cancelar
			</Button>
			<Button type="submit" form="reassign">Reasignar</Button>
		{/snippet}
	</Modal>

	<div class="screen__action">
		<Button href={resolve('/(app)/logins/[id]', { id: String(login.id) })} variant="secondary">
			Cancelar
		</Button>
		<Button type="button" form="reassign" onclick={askToConfirm}>Reasignar</Button>
	</div>
</Screen>
