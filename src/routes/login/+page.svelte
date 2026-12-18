<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Input from '#lib/components/Input.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();

	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
</script>

<svelte:head>
	<title>Entrar · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader backHref={resolve('/')} />
	{/snippet}

	<form class="login form-stack" method="POST" novalidate use:enhance={withBannerScroll()}>
		<FormBanner message={errors.banner} />
		<img class="login__logo" src="/banquetes-consuelo-c-logo.svg" alt="Banquetes Consuelo C" />
		<Field label="Usuario" id="username" error={errors.of('username')}>
			<Input
				id="username"
				name="username"
				value={form?.username ?? ''}
				placeholder="Tu usuario"
				autocomplete="username"
				autocapitalize="none"
				required
				aria-invalid={form?.invalid || undefined !== errors.of('username')}
			/>
		</Field>
		<Field label="Contraseña" id="password" error={errors.of('password')}>
			<Input
				id="password"
				name="password"
				type="password"
				placeholder="Tu contraseña"
				autocomplete="current-password"
				required
				aria-invalid={form?.invalid || undefined !== errors.of('password')}
			/>
		</Field>
		<Button type="submit">Entrar</Button>
	</form>
</Screen>

<style>
	.login {
		max-width: 400px;
		margin: 0 auto;
	}

	.login :global(.btn) {
		max-width: none;
	}

	.login__logo {
		width: 75%;
		margin: calc(3 * var(--space-14)) auto var(--space-12);
	}
</style>
