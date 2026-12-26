<!-- PROTOTYPE, throwaway (#1268). Two cuadre layouts, switch with ?variant=A|B. Never merge. -->
<script lang="ts">
	/* eslint-disable -- throwaway prototype (#1268) */
	import { enhance, type SubmitFunction } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Input from '#lib/components/Input.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { formatBalance, formatPesos, formatSignedPesos } from '#lib/format.ts';
	import { parsePesos } from '#lib/payroll.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const VARIANTS = [
		{ key: 'A', name: 'Ledger + confirmation dialog' },
		{ key: 'B', name: 'Inline confirmation step' }
	];
	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');

	const person = $derived(data.person);
	const backHref = $derived(
		resolve('/(app)/efectivo/[persona]', { persona: String(data.person.employeeId) })
	);

	let countedText = $state('');
	let isConfirming = $state(false);
	let formElement: HTMLFormElement | undefined = $state();

	const hasCount = $derived('' !== countedText.trim());
	const difference = $derived(parsePesos(countedText) - person.balance);
	const tone = $derived(!hasCount ? '' : 0 === difference ? 'exact' : 'short');
	const consequence = $derived(
		0 < difference
			? `Se registrará un ingreso de ${formatPesos(difference)} en la cuenta de ${person.name}.`
			: `Se registrará un egreso de ${formatPesos(-difference)} en la cuenta de ${person.name}.`
	);

	$effect(() => {
		countedText;
		isConfirmed = false;
		if ('B' === variant) isConfirming = false;
	});

	let isConfirmed = false;

	const confirmFirst: SubmitFunction = ({ cancel }) => {
		if (0 !== difference && !isConfirmed) {
			cancel();
			isConfirming = true;
		}
	};

	function confirmAndSubmit() {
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

	<div class="narrow">
		<p class="meta lead">Cuenta el efectivo de {person.name} y escribe cuánto hay.</p>

		<form
			id="count"
			method="POST"
			novalidate
			bind:this={formElement}
			use:enhance={withBannerScroll(confirmFirst)}
		>
			<FormBanner message={errors.banner} />

			<ul class="ledger">
				<li class="ledger__row">
					<span>Tiene</span><b>{formatBalance(person.balance)}</b>
				</li>
				<li class="ledger__row ledger__row--input">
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
				</li>
				<li class="ledger__row ledger__row--difference {tone}" aria-live="polite">
					<span>Diferencia</span>
					<b>
						{#if !hasCount}—{:else if 0 === difference}$0 · cuadra{:else}{formatSignedPesos(
								difference
							)}{/if}
					</b>
				</li>
			</ul>

			<div class="form-stack">
				<Field label="Nota (opcional)" id="note">
					<Textarea id="note" name="note" placeholder="Ej. Contado con Carlos en la oficina" />
				</Field>
			</div>

			{#if 'B' === variant && isConfirming}
				<div class="confirm" role="alert">
					<b>¿Registrar la diferencia?</b>
					<p>{consequence}</p>
					<div class="confirm__actions">
						<Button variant="secondary" type="button" onclick={() => (isConfirming = false)}>
							Volver a contar
						</Button>
						<Button type="button" onclick={confirmAndSubmit}>Sí, guardar cuadre</Button>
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

{#if 'A' === variant}
	<Modal bind:open={isConfirming} title="¿Registrar la diferencia?" body={consequence}>
		{#snippet actions()}
			<Button variant="secondary" type="button" onclick={() => (isConfirming = false)}>
				Volver a contar
			</Button>
			<Button type="button" onclick={confirmAndSubmit}>Sí, guardar cuadre</Button>
		{/snippet}
	</Modal>
{/if}

<PrototypeSwitcher variants={VARIANTS} />

<style>
	/* stylelint-disable */
	p {
		margin: 0;
	}

	.narrow {
		max-width: 560px;
	}

	.lead {
		margin-bottom: var(--space-6);
	}

	.ledger {
		padding: 0;
		margin: 0 0 var(--space-8);
		list-style: none;
		font-variant-numeric: tabular-nums;
	}

	.ledger__row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 44px;
		padding: var(--space-3) 0;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.ledger__row--input {
		display: block;
		padding: var(--space-5) 0;
	}

	.ledger__row--difference {
		padding: var(--space-4);
		margin-top: var(--space-3);
		font-size: var(--text-lg);
		border: 0;
		border-radius: var(--radius-input);
		background: var(--surface-subtle);
	}

	.ledger__row--difference.short {
		color: var(--warning-fg, #8a5a00);
		background: var(--warning-bg, #fff4d6);
	}

	.ledger__row--difference.exact {
		color: var(--success-fg, #1d6b3a);
		background: var(--success-bg, #e3f4e8);
	}

	.confirm {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-6);
		margin-top: var(--space-8);
		background: var(--warning-bg, #fff4d6);
		border: var(--border-w) solid var(--warning-border, #e0b84a);
		border-radius: var(--radius-input);
	}

	.confirm__actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
		justify-content: flex-end;
		margin-top: var(--space-3);
	}
</style>
