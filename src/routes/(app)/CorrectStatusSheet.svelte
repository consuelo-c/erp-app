<script lang="ts">
	import { enhance } from '$app/forms';
	import Button from '#lib/components/Button.svelte';
	import Choice from '#lib/components/Choice.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import Field from '#lib/components/Field.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Select from '#lib/components/Select.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import { createMessageErrors } from '#lib/form-errors.svelte.ts';
	import { ORDER_STATUS_LABELS } from '#lib/labels.ts';
	import { changesCancellation, hasActiveExtension } from '#lib/orders.ts';
	import type { OrderStatus } from '#lib/server/services/orders.ts';

	interface Props {
		open: boolean;
		orderId: number;
		status: OrderStatus;
		message: string | undefined;
		productsMessage: string | undefined;
		extensions: readonly { status: OrderStatus }[];
		accountantNotice: string | null;
	}

	let {
		open = $bindable(),
		orderId,
		status,
		message,
		productsMessage,
		extensions,
		accountantNotice
	}: Props = $props();

	const statusErrors = createMessageErrors('status', 'correctMessage', () => message);

	const productsLeftErrors = createMessageErrors(
		'productsLeft',
		'productsMessage',
		() => productsMessage
	);

	let newStatus = $state('');
	let productsLeft = $state('');
	let reason = $state('');

	const options = $derived(
		(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).filter((each) => each !== status)
	);

	$effect(() => {
		if (open) {
			newStatus = '';
			productsLeft = '';
			reason = '';
			statusErrors.reset();
			productsLeftErrors.reset();
		}
	});
</script>

<Modal
	bind:open
	title="Corregir estado del pedido #{orderId}"
	body="Cambia el estado sin seguir el orden de los pasos. No mueve dinero ni inventario; los reembolsos se registran en «Cobrar o devolver»."
>
	<form
		id="correct-status"
		method="POST"
		action="?/corregir"
		novalidate
		use:enhance={statusErrors.submit(
			productsLeftErrors.submit(() => async ({ result, update }) => {
				if ('success' === result.type) {
					open = false;
				}
				await update({ reset: false });
			})
		)}
	>
		<FormBanner message={statusErrors.errors.banner ?? productsLeftErrors.errors.banner} />
		<Field label="Nuevo estado" id="correct-status-to" error={statusErrors.errors.of('status')}>
			<Select
				id="correct-status-to"
				name="status"
				aria-invalid={undefined !== statusErrors.errors.of('status')}
				bind:value={newStatus}
			>
				<option value="">Escoge el nuevo estado</option>
				{#each options as each (each)}
					<option value={each}>{ORDER_STATUS_LABELS[each]}</option>
				{/each}
			</Select>
		</Field>
		{#if 'CANCELLED' === newStatus}
			<Choice
				legend="¿Los productos salieron de la bodega?"
				error={productsLeftErrors.errors.of('productsLeft')}
			>
				<Chip
					type="radio"
					name="productsLeft"
					value="yes"
					label="Sí"
					checked={'yes' === productsLeft}
					onchange={() => (productsLeft = 'yes')}
				/>
				<Chip
					type="radio"
					name="productsLeft"
					value="no"
					label="No"
					checked={'no' === productsLeft}
					onchange={() => (productsLeft = 'no')}
				/>
			</Choice>
		{/if}
		{#if null !== accountantNotice && changesCancellation(status, newStatus as OrderStatus | '')}
			<div class="accountant"><Notice tone="warning">{accountantNotice}</Notice></div>
		{/if}
		{#if hasActiveExtension(extensions)}
			<p class="warning" role="status">
				El pedido tiene una extensión sin cancelar. Corrige también la extensión si hace falta.
			</p>
		{/if}
		<Field label="Motivo (opcional)" id="correct-status-reason">
			<Textarea
				id="correct-status-reason"
				name="reason"
				placeholder="Ej. Lo marcaron como entregado por error"
				bind:value={reason}
			/>
		</Field>
	</form>
	{#snippet actions()}
		<Button type="button" variant="secondary" onclick={() => (open = false)}>Volver</Button>
		<Button type="submit" form="correct-status" size="md">Corregir estado</Button>
	{/snippet}
</Modal>

<style>
	.accountant {
		margin-block: var(--field-gap);
	}

	.warning {
		margin: 0;
		font-size: var(--text-label);
		font-weight: var(--weight-semibold);
		color: var(--text-body);
	}
</style>
