<script lang="ts">
	import { enhance } from '$app/forms';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Input from '#lib/components/Input.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import { getTodaysDate } from '#lib/datetime.ts';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { nextVacationSeason, type VacationSeason } from '#lib/vacation-seasons.ts';
	import type { SubmitFunction } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let edited = $state<VacationSeason[] | null>(null);
	const seasons = $derived(edited ?? data.seasons);

	const errors = createFormErrors(() => form);
	provideFormErrors(errors);

	let listInput: HTMLInputElement;

	function markUnsaved() {
		listInput.dispatchEvent(new Event('input', { bubbles: true }));
	}

	function change(index: number, changes: Partial<VacationSeason>) {
		edited = seasons.map((season, i) => (index === i ? { ...season, ...changes } : season));
		errors.clear(String(index));
	}

	function add() {
		edited = [...seasons, nextVacationSeason(seasons, getTodaysDate())];
		markUnsaved();
	}

	function remove(index: number) {
		edited = seasons.filter((_, i) => index !== i);
		errors.clear(String(index));
		markUnsaved();
	}

	const afterSave: SubmitFunction = () => {
		return async ({ result, update }) => {
			await update({ reset: false });
			if ('success' === result.type) {
				edited = null;
			}
		};
	};
</script>

<svelte:head>
	<title>Temporada de vacaciones · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Temporada de vacaciones" />
	{/snippet}

	<UnsavedChangesGuard form="seasons" />

	{#if form?.saved}
		<div class="seasons__notice">
			<Notice tone="success">Temporadas guardadas con éxito</Notice>
		</div>
	{/if}

	<form
		id="seasons"
		class="form-stack"
		method="POST"
		action="?/guardar"
		novalidate
		use:enhance={withBannerScroll(afterSave)}
	>
		<FormBanner message={errors.banner} />
		<input bind:this={listInput} type="hidden" name="seasons" value={JSON.stringify(seasons)} />

		{#each seasons as season, index (index)}
			<div class="seasons__range">
				<div class="seasons__dates">
					<Field label="Desde" id="from-{index}">
						<Input
							id="from-{index}"
							type="date"
							value={season.from}
							aria-invalid={undefined !== errors.of(String(index))}
							oninput={(event) => change(index, { from: event.currentTarget.value })}
						/>
					</Field>
					<Field label="Hasta" id="to-{index}">
						<Input
							id="to-{index}"
							type="date"
							value={season.to}
							aria-invalid={undefined !== errors.of(String(index))}
							oninput={(event) => change(index, { to: event.currentTarget.value })}
						/>
					</Field>
					<IconButton
						icon="trash"
						label="Quitar temporada {index + 1}"
						onclick={() => remove(index)}
					/>
				</div>
				{#if errors.of(String(index))}
					<p class="seasons__error">{errors.of(String(index))}</p>
				{/if}
			</div>
		{:else}
			<p class="note">No hay temporadas de vacaciones.</p>
		{/each}

		<Button type="button" variant="outlined" inline onclick={add}>+ Agregar</Button>
	</form>

	<div class="screen__action">
		<Button type="submit" form="seasons">Guardar</Button>
	</div>
	<p class="note">Cada cambio queda registrado con tu usuario.</p>
</Screen>

<style>
	.seasons__notice {
		margin-block: var(--space-5);
	}

	.seasons__dates {
		display: flex;
		gap: var(--space-6);
		align-items: flex-end;
	}

	.seasons__error {
		margin: var(--space-3) 0 0;
		font: var(--type-caption);
		color: var(--message-error-fg);
	}
</style>
