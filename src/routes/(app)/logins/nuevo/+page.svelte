<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import Input from '#lib/components/Input.svelte';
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
	import RolesField from '../RolesField.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const errorOf = errors.of;
</script>

<svelte:head>
	<title>Nuevo login · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Nuevo login" backHref={resolve('/(app)/logins')} />
	{/snippet}

	<UnsavedChangesGuard form="login" />

	<form id="login" class="form-stack" method="POST" novalidate use:enhance={withBannerScroll()}>
		<FormBanner message={errors.banner} />
		<Field label="Usuario" id="username" error={errorOf('username')}>
			<Input
				id="username"
				name="username"
				value={form?.values.username ?? ''}
				aria-invalid={undefined !== errorOf('username')}
				placeholder="Ej. bodega"
				autocapitalize="none"
				autocomplete="off"
				required
			/>
		</Field>
		<RolesField chosen={form?.values.roles ?? []} error={errorOf('roles')} />
		<Field label="Empleado (opcional)" id="employee_id" error={errorOf('employee_id')}>
			<Select
				id="employee_id"
				name="employee_id"
				value={form?.values.employee_id ?? ''}
				aria-invalid={undefined !== errorOf('employee_id')}
			>
				<option value="">Sin empleado</option>
				{#each data.employees as employee (employee.id)}
					<option value={String(employee.id)}>{employee.fullName}</option>
				{/each}
			</Select>
		</Field>
		<Field label="Contraseña" id="password" error={errorOf('password')}>
			<Input
				id="password"
				name="password"
				type="password"
				aria-invalid={undefined !== errorOf('password')}
				placeholder="Contraseña inicial"
				autocomplete="new-password"
				minlength={8}
				required
			/>
		</Field>
	</form>

	<div class="screen__action">
		<Button href={resolve('/(app)/logins')} variant="secondary">Cancelar</Button>
		<Button type="submit" form="login">Crear login</Button>
	</div>
</Screen>
