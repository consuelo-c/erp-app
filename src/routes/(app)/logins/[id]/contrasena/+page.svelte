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
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import Facts from '../../Facts.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const errorOf = errors.of;
</script>

<svelte:head>
	<title>Cambiar contraseña · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader
			title="Cambiar contraseña"
			backHref={resolve('/(app)/logins/[id]', { id: String(data.login.id) })}
		/>
	{/snippet}

	<UnsavedChangesGuard form="password" />

	<Facts rows={[['Login', data.login.username]]} />

	<form id="password" class="form-stack" method="POST" novalidate use:enhance={withBannerScroll()}>
		<FormBanner message={errors.banner} />
		<Field
			label="Nueva contraseña"
			id="password_input"
			hint="Entrégasela a la persona directamente."
			error={errorOf('password')}
		>
			<Input
				id="password_input"
				name="password"
				type="password"
				aria-invalid={undefined !== errorOf('password')}
				autocomplete="new-password"
				minlength={8}
				required
			/>
		</Field>
	</form>

	<div class="screen__action">
		<Button href={resolve('/(app)/logins/[id]', { id: String(data.login.id) })} variant="secondary">
			Cancelar
		</Button>
		<Button type="submit" form="password">Guardar contraseña</Button>
	</div>
</Screen>
