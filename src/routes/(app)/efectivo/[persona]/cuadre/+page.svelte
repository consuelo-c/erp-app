<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Input from '#lib/components/Input.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { formatBalance, formatSignedPesos } from '#lib/format.ts';
	import { CASH_CONCEPT_LABELS } from '#lib/labels.ts';
	import { parsePesos } from '#lib/payroll.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const person = $derived(data.person);
	const backHref = $derived(
		resolve('/(app)/efectivo/[persona]', { persona: String(data.person.employeeId) })
	);

	let countedText = $state('');

	const difference = $derived(parsePesos(countedText) - person.balance);

	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const errorOf = errors.of;
</script>

<svelte:head>
	<title>Cuadrar · {person.name} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Cuadrar" {backHref} />
	{/snippet}

	<UnsavedChangesGuard form="count" />

	<ul class="detail-list figures">
		<li class="detail-list__row--plain"><span>Persona</span><span>{person.name}</span></li>
		<li class="detail-list__row--strong">
			<span>Tiene</span><span>{formatBalance(person.balance)}</span>
		</li>
	</ul>

	<form id="count" method="POST" novalidate use:enhance={withBannerScroll()}>
		<FormBanner message={errors.banner} />
		<div class="form-stack">
			<Field label="Efectivo contado" id="counted" error={errorOf('counted')}>
				<Input
					id="counted"
					name="counted"
					inputmode="numeric"
					placeholder="$0"
					bind:value={countedText}
					required
					aria-invalid={undefined !== errorOf('counted')}
				/>
			</Field>

			{#if '' !== countedText.trim()}
				<p class="meta" aria-live="polite">
					{#if 0 === difference}
						Cuadra: no se registra ninguna diferencia.
					{:else}
						Diferencia {formatSignedPesos(difference)} · se registra como {CASH_CONCEPT_LABELS[
							0 < difference ? 'OTHER_INCOME' : 'OTHER_EXPENSE'
						].toLowerCase()}
					{/if}
				</p>
			{/if}

			<Field label="Nota (opcional)" id="note">
				<Textarea id="note" name="note" placeholder="Ej. Contado con Carlos en la oficina" />
			</Field>
		</div>

		<div class="screen__action">
			<Button href={backHref} variant="secondary">Cancelar</Button>
			<Button type="submit">Guardar cuadre</Button>
		</div>
	</form>
</Screen>

<style>
	.figures {
		margin-bottom: var(--space-9);
	}
</style>
