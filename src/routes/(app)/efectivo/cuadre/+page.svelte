<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Input from '#lib/components/Input.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { cuadreDifference, hasDifference } from '#lib/cuadre-difference.ts';
	import { formatBalance, formatSignedPesos } from '#lib/format.ts';
	import CashStatementView from '../CashStatementView.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const person = $derived(data.person);
	const backHref = $derived(data.back ?? resolve('/(app)/efectivo'));

	let countedText = $state('');
	let isConfirming = $state(false);
	let isConfirmed = false;
	let formElement: HTMLFormElement | undefined = $state();

	const difference = $derived(
		cuadreDifference(countedText, person?.balance ?? 0, person?.name ?? '')
	);

	$effect(() => {
		void countedText;
		isConfirming = false;
		isConfirmed = false;
	});

	const confirmFirst: SubmitFunction = ({ cancel }) => {
		if (!isConfirmed && hasDifference(difference)) {
			cancel();
			isConfirming = true;
		}
	};

	function confirmAndSave() {
		isConfirmed = true;
		formElement?.requestSubmit();
	}

	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const errorOf = errors.of;
</script>

<svelte:head>
	<title>Cuadre · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Cuadre" {backHref} />
	{/snippet}

	<UnsavedChangesGuard form="count" />

	<form
		method="get"
		class="picker"
		novalidate
		onchange={(event) => event.currentTarget.requestSubmit()}
	>
		{#if null !== data.back}
			<input type="hidden" name="volver" value={data.back} />
		{/if}
		<Field label="Persona" id="persona">
			<Select id="persona" name="persona" value={String(person?.employeeId ?? '')}>
				<option value="">Escoge a quién cuadrar</option>
				{#each data.people as candidate (candidate.employeeId)}
					<option value={String(candidate.employeeId)}>{candidate.name}</option>
				{/each}
			</Select>
		</Field>
	</form>

	{#if null !== person && null !== data.statement}
		<form
			id="count"
			method="POST"
			novalidate
			bind:this={formElement}
			use:enhance={withBannerScroll(confirmFirst)}
		>
			<FormBanner message={errors.banner} />
			<input type="hidden" name="employee_id" value={person.employeeId} />
			{#if null !== data.back}
				<input type="hidden" name="volver" value={data.back} />
			{/if}
			<div class="form-stack">
				<p class={['readout', `readout--${difference.state}`]} aria-live="polite">
					<span>Diferencia</span>
					<b>
						{#if 'none' === difference.state}—{:else if 'exact' === difference.state}$0 · cuadra{:else}{formatSignedPesos(
								difference.amount
							)}{/if}
					</b>
				</p>

				<p class="have"><span>Tiene</span><b>{formatBalance(person.balance)}</b></p>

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

				{#if '' !== difference.sentence}
					<Notice tone="warning"><p>{difference.sentence}</p></Notice>
				{/if}

				<Field label="Nota (opcional)" id="note">
					<Textarea id="note" name="note" placeholder="Ej. Contado con Carlos en la oficina" />
				</Field>
			</div>

			{#if isConfirming}
				<div class="confirm">
					<Notice tone="warning">
						<p><b>¿Registrar la diferencia?</b></p>
						<p>{difference.sentence}</p>
					</Notice>
					<div class="screen__action">
						<Button variant="outlined" type="button" onclick={() => (isConfirming = false)}>
							Volver a contar
						</Button>
						<Button type="button" onclick={confirmAndSave}>Sí, guardar cuadre</Button>
					</div>
				</div>
			{:else}
				<div class="screen__action">
					<Button href={backHref} variant="outlined">Cancelar</Button>
					<Button type="submit">Guardar cuadre</Button>
				</div>
			{/if}
		</form>

		<CashStatementView statement={data.statement} name={person.name} />
	{/if}
</Screen>

<style>
	.picker {
		margin-bottom: var(--space-9);
	}

	.have,
	.readout {
		display: flex;
		gap: var(--space-4);
		align-items: center;
		justify-content: space-between;
		margin: 0;
		font-variant-numeric: tabular-nums;
	}

	.readout {
		flex-direction: column;
		align-items: flex-start;
		padding: var(--space-7) var(--space-5);
		background: var(--surface-subtle);
		border-radius: var(--radius-md);
	}

	.readout b {
		font: var(--type-total);
		overflow-wrap: anywhere;
	}

	.readout--exact {
		color: var(--message-success-fg);
		background: var(--message-success-bg);
	}

	.readout--short,
	.readout--over {
		color: var(--message-warning-fg);
		background: var(--message-warning-bg);
	}

	.confirm p {
		margin: 0;
	}

	form + :global(h2) {
		margin-top: var(--space-9);
	}
</style>
