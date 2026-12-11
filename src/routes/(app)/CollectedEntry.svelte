<script lang="ts">
	import { enhance } from '$app/forms';
	import Button from '$lib/components/Button.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import Choice from '$lib/components/Choice.svelte';
	import Field from '$lib/components/Field.svelte';
	import IconButton from '$lib/components/IconButton.svelte';
	import Input from '$lib/components/Input.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import UnsavedChangesGuard from '$lib/components/UnsavedChangesGuard.svelte';
	import { collectedHint, splitCollected, type Collected } from '$lib/collected';
	import { formatInteger } from '$lib/format';
	import { PAYMENT_METHOD_LABELS } from '$lib/labels';
	import { parsePesos } from '$lib/payroll';

	type Props = {
		title: string;
		lead: string;
		closeHref: string;
		amount: number;
		/** Only «Registrar lo cobrado» splits its amount: the Saldo and the deposit pending. */
		owed?: Collected;
		notesPlaceholder: string;
		isOffline: boolean;
		form: { message?: string; errors?: Record<string, string> } | null | undefined;
	};

	let { title, lead, closeHref, amount, owed, notesPlaceholder, isOffline, form }: Props = $props();

	// Prefilled once from the order; the form is the person's draft from there on.
	/* svelte-ignore state_referenced_locally */
	let typed = $state(formatInteger(amount));

	const hint = $derived(
		undefined === owed ? null : collectedHint(splitCollected(parsePesos(typed), owed))
	);
	const methods = ['CASH', 'TRANSFER'] as const;
</script>

<Screen>
	{#snippet header()}
		<ScreenHeader {title}>
			<IconButton icon="close" label="Cerrar" href={closeHref} />
		</ScreenHeader>
	{/snippet}

	<UnsavedChangesGuard form="collected" />

	<form id="collected" class="form-stack" method="POST" use:enhance>
		<p class="meta">{lead}</p>
		<Field label="Monto" id="amount" hint={hint ?? undefined} error={form?.errors?.amount}>
			<Input
				id="amount"
				name="amount"
				inputmode="numeric"
				placeholder="$0"
				required
				aria-invalid={undefined !== form?.errors?.amount}
				bind:value={typed}
			/>
		</Field>
		<Choice legend="Método">
			{#each methods as value (value)}
				<Chip
					type="radio"
					name="payment_method"
					{value}
					label={PAYMENT_METHOD_LABELS[value]}
					checked={'CASH' === value}
				/>
			{/each}
		</Choice>
		<Field label="Nota (opcional)" id="notes" hint="La ve todo el equipo, nunca el cliente.">
			<Input id="notes" name="notes" placeholder={notesPlaceholder} />
		</Field>

		{#if isOffline}
			<Notice tone="error">Sin conexión. Registra cuando tengas señal.</Notice>
		{:else if form?.message}
			<Notice tone="error">{form.message}</Notice>
		{/if}

		<div class="screen__action">
			<Button type="submit" disabled={isOffline}>Registrar</Button>
		</div>
	</form>
</Screen>
