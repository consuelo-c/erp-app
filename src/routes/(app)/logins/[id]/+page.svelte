<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import ActionMenu, { type MenuAction } from '#lib/components/ActionMenu.svelte';
	import Button from '#lib/components/Button.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import type { SubmitFunction } from '$app/forms';
	import Facts from '../Facts.svelte';
	import RolesField from '../RolesField.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const login = $derived(data.login);
	const id = $derived(String(login.id));

	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const errorOf = errors.of;

	let deactivateOpen = $state(false);
	let reactivateForm = $state<HTMLFormElement>();

	const menuActions: MenuAction[] = $derived([
		{
			label: 'Cambiar contraseña',
			icon: 'key-round',
			group: 'edit',
			href: resolve('/(app)/logins/[id]/contrasena', { id })
		},
		{
			label: 'Reasignar a otro empleado',
			icon: 'user-pen',
			group: 'edit',
			href: resolve('/(app)/logins/[id]/reasignar', { id })
		},
		login.isActive
			? {
					label: 'Desactivar',
					icon: 'ban',
					group: 'danger',
					onclick: () => (deactivateOpen = true)
				}
			: {
					label: 'Reactivar',
					icon: 'user-check',
					group: 'edit',
					onclick: () => reactivateForm?.requestSubmit()
				}
	]);

	const closeDialog: SubmitFunction = () => {
		return async ({ update }) => {
			await update();
			deactivateOpen = false;
		};
	};
</script>

<svelte:head>
	<title>{login.username} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title={login.username} backHref={resolve('/(app)/logins')}>
			{#snippet actions()}
				<ActionMenu actions={menuActions} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	<UnsavedChangesGuard form="roles" />

	<Facts
		rows={[
			['Estado', login.isActive ? 'Activo' : 'Inactivo'],
			[
				'Empleado',
				login.employee?.fullName ?? 'Sin empleado',
				login.employee
					? resolve('/(app)/personal/[id]', { id: String(login.employee.id) })
					: undefined
			]
		]}
	/>

	<form
		id="roles"
		class="form-stack"
		method="POST"
		action="?/roles"
		novalidate
		use:enhance={withBannerScroll()}
	>
		<FormBanner message={errors.banner} />
		<RolesField chosen={form?.roles ?? login.roles} error={errorOf('roles')} />
	</form>

	<form
		id="deactivate"
		method="POST"
		action="?/deactivate"
		novalidate
		use:enhance={closeDialog}
		hidden
	></form>
	<form
		id="reactivate"
		method="POST"
		action="?/reactivate"
		novalidate
		use:enhance
		hidden
		bind:this={reactivateForm}
	></form>
	<Modal
		bind:open={deactivateOpen}
		title="¿Desactivar el login {login.username}?"
		body="Nadie podrá entrar con este usuario. El login no se elimina."
	>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (deactivateOpen = false)}>
				Cancelar
			</Button>
			<Button type="submit" form="deactivate">Desactivar</Button>
		{/snippet}
	</Modal>

	<div class="screen__action">
		<Button type="submit" form="roles">Guardar cambios</Button>
	</div>
	<p class="note">Los logins no se eliminan. Desactívalo para bloquear la entrada.</p>
</Screen>
