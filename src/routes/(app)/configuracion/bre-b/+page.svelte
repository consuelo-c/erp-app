<script lang="ts">
	import { enhance } from '$app/forms';
	import Button from '$lib/components/Button.svelte';
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import { BREB_KEY_MAX_LENGTH } from '$lib/settings';
	import type { SubmitFunction } from '@sveltejs/kit';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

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

	<form method="POST" enctype="multipart/form-data" class="breb-form" use:enhance={afterSave}>
		{#if form?.saved}
			<Notice tone="success">✓ Guardado</Notice>
		{/if}

		<Field
			label="QR de Bre-B"
			id="qr"
			hint="PNG o SVG, de hasta 200 KB. Lo ven los clientes al final de su cotización y su pedido."
			error={form?.errors?.qr}
		>
			{#if preview}
				<img class="breb-form__preview" src={preview} alt="QR de Bre-B" />
			{/if}
			<input id="qr" name="qr" type="file" accept="image/png,image/svg+xml" onchange={pick} />
		</Field>
		{#if saved.qr && !cleared}
			<Button type="button" variant="secondary" size="sm" inline onclick={() => (cleared = true)}>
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
			error={form?.errors?.key}
		>
			<Input
				id="key"
				name="key"
				value={form?.key ?? saved.key}
				maxlength={BREB_KEY_MAX_LENGTH + 50}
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

	.breb-form__preview {
		display: block;
		width: 100%;
		max-width: 320px;
		height: auto;
		margin-bottom: var(--space-4);
	}
</style>
