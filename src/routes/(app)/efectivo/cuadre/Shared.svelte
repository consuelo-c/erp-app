<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import Input from '#lib/components/Input.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import { formatBalance, formatSignedPesos } from '#lib/format.ts';
	import { cuadreDifference } from '#lib/cuadre-difference.ts';
	import { resolve } from '$app/paths';

	interface Props {
		personId: number;
		name: string;
		balance: number;
		form: { message?: string; errors?: Record<string, string>; stub?: { counted: string; note: string } } | null;
		big?: boolean;
		hideHave?: boolean;
	}

	let { personId, name, balance, form, big = false, hideHave = false }: Props = $props();

	let countedText = $state('');
	const difference = $derived(cuadreDifference(countedText, balance, name));
	const diffText = $derived(
		'none' === difference.state
			? '—'
			: 'exact' === difference.state
				? '$0 · cuadra'
				: formatSignedPesos(difference.amount)
	);
</script>

<form method="POST" novalidate>
	<input type="hidden" name="persona" value={personId} />
	<div class="form-stack">
		{#if form?.message}<Notice tone="warning"><p>{form.message}</p></Notice>{/if}
		{#if form?.stub}
			<Notice tone="success">
				<p>
					<b>Prototipo: no se guardó nada.</b> Se guardaría un cuadre con contado {form.stub.counted}.
				</p>
			</Notice>
		{/if}
		{#if !hideHave}
			<p class="have"><span>Tiene</span><b>{formatBalance(balance)}</b></p>
		{/if}

		{#if big}
			<p class={['readout', `band--${difference.state}`]} aria-live="polite">
				<span>Diferencia</span>
				<b>{diffText}</b>
			</p>
		{/if}

		<Field label="Efectivo contado" id="counted" error={form?.errors?.counted}>
			<Input
				id="counted"
				name="counted"
				inputmode="numeric"
				placeholder="$0"
				bind:value={countedText}
				required
			/>
		</Field>

		{#if !big}
			<p class={['band', `band--${difference.state}`]} aria-live="polite">
				<span>Diferencia</span>
				<b>{diffText}</b>
			</p>
		{/if}
		{#if difference.sentence}
			<Notice tone="warning"><p>{difference.sentence}</p></Notice>
		{/if}

		<Field label="Nota (opcional)" id="note">
			<Textarea id="note" name="note" placeholder="Ej. Contado con Carlos en la oficina" />
		</Field>
	</div>
	<div class="screen__action">
		<Button href={resolve('/(app)/efectivo')} variant="outlined">Cancelar</Button>
		<Button type="submit">Guardar cuadre</Button>
	</div>
</form>

<style>
	.have,
	.band,
	.readout {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		margin: 0;
		font-variant-numeric: tabular-nums;
	}
	.band,
	.readout {
		padding: var(--space-4) var(--space-5);
		background: var(--surface-subtle);
		border-radius: var(--radius-md);
	}
	.readout {
		flex-direction: column;
		align-items: flex-start;
		padding: var(--space-7) var(--space-5);
	}
	.readout b {
		font: var(--type-total);
		font-size: 2.5rem;
		overflow-wrap: anywhere;
	}
	.band--exact {
		color: var(--message-success-fg);
		background: var(--message-success-bg);
	}
	.band--short,
	.band--over {
		color: var(--message-warning-fg);
		background: var(--message-warning-bg);
	}
</style>
