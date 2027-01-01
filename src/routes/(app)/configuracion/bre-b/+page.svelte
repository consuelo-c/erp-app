<script lang="ts">
	import { enhance } from '$app/forms';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Input from '#lib/components/Input.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { BREB_KEY_MAX_LENGTH } from '#lib/settings.ts';
	import type { SubmitFunction } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const errors = createFormErrors(() => form);
	provideFormErrors(errors);

	const saved = $derived(form?.breB ?? data.breB);
	let picked = $state<string | null>(null);
	let cleared = $state(false);
	const preview = $derived(cleared ? '' : (picked ?? saved.qr));

	function pick(event: Event & { currentTarget: HTMLInputElement }) {
		const file = event.currentTarget.files?.[0];
		cleared = false;
		picked = file ? URL.createObjectURL(file) : null;
	}

	const afterSave: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false });
			picked = null;
			cleared = false;
		};
	};
</script>

<svelte:head>
	<title>Pagos Bre-B · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Pagos Bre-B" />
	{/snippet}

	<form
		method="POST"
		enctype="multipart/form-data"
		class="breb-form"
		novalidate
		use:enhance={withBannerScroll(afterSave)}
	>
		<FormBanner message={errors.banner} />
		{#if form?.saved}
			<Notice tone="success">Pagos Bre-B guardados con éxito</Notice>
		{/if}

		<Field
			label="QR de Bre-B"
			id="qr"
			hint="PNG o SVG, de hasta 200 KB. Lo ven los clientes al final de su cotización y su pedido."
			error={errors.of('qr')}
		>
			{#if preview}
				<img class="breb-form__preview" src={preview} alt="QR de Bre-B" />
			{/if}
			<input
				id="qr"
				name="qr"
				type="file"
				accept="image/png,image/svg+xml"
				aria-invalid={undefined !== errors.of('qr')}
				onchange={pick}
			/>
		</Field>
		{#if saved.qr && !cleared}
			<Button type="button" variant="outlined" size="sm" inline onclick={() => (cleared = true)}>
				Quitar QR
			</Button>
		{/if}
		{#if cleared}
			<input type="hidden" name="clearQr" value="true" />
		{/if}

		<Field
			label="Llave"
			id="key"
			hint="Sin llave, los clientes no ven el bloque «Paga con Bre-B»."
			error={errors.of('key')}
		>
			<Input
				id="key"
				name="key"
				value={form?.key ?? saved.key}
				maxlength={BREB_KEY_MAX_LENGTH + 50}
				aria-invalid={undefined !== errors.of('key')}
			/>
		</Field>

		<Button type="submit">Guardar</Button>
	</form>
</Screen>

<style>
	.breb-form {
		display: flex;
		flex-direction: column;
		gap: var(--field-gap);
	}

	.breb-form input[type='file'][aria-invalid='true'] {
		outline: var(--border-w-strong) solid var(--message-error-fg);
		outline-offset: var(--space-1);
	}

	.breb-form__preview {
		display: block;
		width: 100%;
		max-width: 320px;
		height: auto;
		margin-bottom: var(--space-4);
	}
</style>
