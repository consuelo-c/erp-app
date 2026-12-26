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
	import Textarea from '#lib/components/Textarea.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { formatBalance, formatSignedPesos } from '#lib/format.ts';
	import { cuadreDifference } from '#lib/cuadre-difference.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const person = $derived(data.person);
	const backHref = $derived(
		resolve('/(app)/efectivo/[persona]', { persona: String(data.person.employeeId) })
	);

	let countedText = $state('');

	let isConfirming = $state(false);
	let isConfirmed = false;
	let formElement: HTMLFormElement | undefined = $state();

	const difference = $derived(cuadreDifference(countedText, person.balance, person.name));

	$effect(() => {
		void countedText;
		isConfirming = false;
		isConfirmed = false;
	});

	const confirmFirst: SubmitFunction = ({ cancel }) => {
		if (!isConfirmed && ('short' === difference.state || 'over' === difference.state)) {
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
	<title>Cuadrar · {person.name} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Cuadrar" {backHref} />
	{/snippet}

	<UnsavedChangesGuard form="count" />

	<div class="cuadre">
		<p class="meta lead">Cuenta el efectivo de {person.name} y escribe cuánto hay.</p>

		<form
			id="count"
			method="POST"
			novalidate
			bind:this={formElement}
			use:enhance={withBannerScroll(confirmFirst)}
		>
			<FormBanner message={errors.banner} />
			<div class="form-stack">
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

				<p class={['band', `band--${difference.state}`]} aria-live="polite">
					<span>Diferencia</span>
					<b>
						{#if 'none' === difference.state}—{:else if 'exact' === difference.state}$0 · cuadra{:else}{formatSignedPesos(
								difference.amount
							)}{/if}
					</b>
				</p>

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
						<Button variant="secondary" type="button" onclick={() => (isConfirming = false)}>
							Volver a contar
						</Button>
						<Button type="button" onclick={confirmAndSave}>Sí, guardar cuadre</Button>
					</div>
				</div>
			{:else}
				<div class="screen__action">
					<Button href={backHref} variant="secondary">Cancelar</Button>
					<Button type="submit">Guardar cuadre</Button>
				</div>
			{/if}
		</form>
	</div>
</Screen>

<style>
	.cuadre {
		max-width: 560px;
	}

	.lead {
		margin: 0 0 var(--space-6);
	}

	.have,
	.band {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin: 0;
		font-variant-numeric: tabular-nums;
	}

	.band {
		padding: var(--space-4) var(--space-5);
		background: var(--surface-subtle);
		border-radius: var(--radius-md);
	}

	.band--exact {
		color: var(--success-fg);
		background: var(--success-bg);
	}

	.band--short,
	.band--over {
		color: var(--warning-fg);
		background: var(--warning-bg);
	}

	.confirm p {
		margin: 0;
	}
</style>
