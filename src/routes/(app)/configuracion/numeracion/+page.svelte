<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Input from '#lib/components/Input.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { NUMBER_SERIES_LABELS } from '#lib/labels.ts';
	import { readNextNumber } from '#lib/numbering.ts';
	import type { NumberSeries } from '#lib/server/services/numbering.ts';
	import type { SubmitFunction } from '@sveltejs/kit';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const errors = createFormErrors(() => form);
	provideFormErrors(errors);

	let typed = $state<Partial<Record<NumberSeries, string>>>({});
	let numberingForm = $state<HTMLFormElement>();
	let isConfirmOpen = $state(false);

	const rows = $derived(
		(Object.entries(NUMBER_SERIES_LABELS) as [NumberSeries, string][]).map(([series, label]) => {
			const { last, next } = data.numbering[series];
			const text = typed[series] ?? String(next);
			const number = readNextNumber(text, last);
			return { series, label, last, next, text, number, isChanged: number !== next };
		})
	);
	const changes = $derived(rows.filter(({ isChanged }) => isChanged));

	function askToConfirm() {
		if (changes.some(({ number }) => null === number)) {
			numberingForm?.requestSubmit();
			return;
		}
		isConfirmOpen = true;
	}

	const afterSave: SubmitFunction = () => {
		return async ({ result, update }) => {
			await update({ reset: false });
			isConfirmOpen = false;
			if ('success' === result.type) {
				typed = {};
			}
			if ('failure' === result.type) {
				await invalidateAll();
			}
		};
	};
</script>

<svelte:head>
	<title>Numeración · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Numeración" />
	{/snippet}

	<UnsavedChangesGuard form="numbering" />

	<form
		id="numbering"
		class="form-stack"
		method="POST"
		novalidate
		bind:this={numberingForm}
		use:enhance={withBannerScroll(afterSave)}
	>
		<FormBanner message={errors.banner} />
		{#if form?.saved}
			<Notice tone="success">Numeración guardada con éxito</Notice>
		{/if}
		<p class="note">
			Escribe el próximo número de cada documento, por ejemplo después de usar números en papel.
		</p>

		{#each rows as { series, label, last, text, isChanged } (series)}
			<Field
				{label}
				id={series}
				hint={0 === last ? 'Todavía no se ha usado ninguno' : `Último usado: ${last}`}
				error={errors.of(series)}
			>
				<Input
					id={series}
					name={isChanged ? series : undefined}
					value={text}
					inputmode="numeric"
					autocomplete="off"
					required
					aria-invalid={undefined !== errors.of(series)}
					oninput={(event) => (typed[series] = event.currentTarget.value)}
				/>
			</Field>
		{/each}
	</form>

	<div class="screen__action">
		<Button type="button" disabled={0 === changes.length} onclick={askToConfirm}>
			Guardar numeración
		</Button>
	</div>
	<p class="note">Cada cambio queda registrado con tu usuario.</p>
</Screen>

<Modal
	bind:open={isConfirmOpen}
	title="¿Cambiar la numeración?"
	body="Los números que se salten no se pueden recuperar después de emitir un documento."
>
	<ul class="detail-list">
		{#each changes as { series, label, next, number } (series)}
			<li><span>{label}</span><span>{next} → {number}</span></li>
		{/each}
	</ul>
	{#snippet actions()}
		<Button type="button" variant="secondary" onclick={() => (isConfirmOpen = false)}>
			Volver
		</Button>
		<Button type="submit" form="numbering" size="md">Cambiar</Button>
	{/snippet}
</Modal>
