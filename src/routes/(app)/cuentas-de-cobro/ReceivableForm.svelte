<script lang="ts">
	import type { SubmitFunction } from '@sveltejs/kit';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Badge from '$lib/components/Badge.svelte';
	import Button from '$lib/components/Button.svelte';
	import Choice from '$lib/components/Choice.svelte';
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import UnsavedChangesGuard from '$lib/components/UnsavedChangesGuard.svelte';
	import { formatCivilDate } from '$lib/datetime';
	import { formatIdNumber, formatPesos } from '$lib/format';
	import type { ReceivableForm } from '$lib/server/services/receivables';
	import { singleReach } from '$lib/whatsapp';

	// Issuing and editing a cuenta de cobro: the client is read-only, and the total follows what's
	// checked. A cuenta always keeps an order: the last one checked can't be unchecked. An order
	// cancelled once in the cuenta is listed, checked, and adds nothing to the total.
	interface Props {
		receivable: ReceivableForm;
		hint: string;
		submitLabel: string;
		failure?: { message: string; errors: Record<string, string> } | null;
	}

	let { receivable, hint, submitLabel, failure }: Props = $props();

	const client = $derived(receivable.client);
	// The phone, or the username when there's no phone.
	const reach = $derived(singleReach(client.phone, client.whatsapp));
	const paymentTermsError = $derived(failure?.errors.payment_terms);
	const message = $derived(failure?.errors.orders ?? failure?.message);

	let checkedIds = $derived(receivable.checkedOrderIds);
	const total = $derived(
		receivable.orders
			.filter((order) => checkedIds.includes(order.id) && !order.isCancelled)
			.reduce((sum, order) => sum + order.orderTotal, 0)
	);

	// A failed save keeps what was typed and checked.
	const keepValues: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false });
		};
	};
</script>

<UnsavedChangesGuard form="receivable" />

<form id="receivable" class="form-stack" method="POST" use:enhance={keepValues}>
	<div>
		<span class="client-label">Cliente</span>
		<div class="client-name">{client.name}</div>
		{#if null !== client.documentId}
			<p class="meta client-line">NIT/C.C. {formatIdNumber(client.documentId)}</p>
		{/if}
		{#if reach}
			<p class="meta client-line">{reach.text}</p>
		{/if}
	</div>

	{#if null === client.documentId}
		<!-- Leads to the client's contact, so it's fixed there instead of created again. -->
		<Notice tone="warning">
			⚠ <a href={resolve('/(app)/contactos/[id]', { id: String(client.contactId) })}
				>Este cliente no tiene cédula ni NIT</a
			>: la cuenta de cobro sale sin documento.
		</Notice>
	{/if}

	<Choice legend="Pedidos" layout="none" {hint}>
		<div class="clients__list">
			{#each receivable.orders as order (order.id)}
				{@const isLastChecked = 1 === checkedIds.length && order.id === checkedIds[0]}
				<label class="client">
					<input
						type="checkbox"
						name="orders"
						value={order.id}
						bind:group={checkedIds}
						disabled={isLastChecked}
					/>
					<span class="client__text">
						<span class="client__name">
							Pedido #{order.id}
							{#if order.isCancelled}
								<Badge tone="cancelled">Cancelado</Badge>
							{/if}
						</span>
						<span class="meta">
							{formatCivilDate(order.eventDate)} · {formatPesos(order.orderTotal)}
						</span>
					</span>
				</label>
				<!-- A disabled checkbox isn't posted. -->
				{#if isLastChecked}
					<input type="hidden" name="orders" value={order.id} />
				{/if}
			{/each}
		</div>
	</Choice>

	<Field label="Forma de pago" id="payment_terms" error={paymentTermsError}>
		<Input
			id="payment_terms"
			name="payment_terms"
			value={receivable.paymentTerms}
			required
			aria-invalid={undefined !== paymentTermsError}
		/>
	</Field>

	<ul class="detail-list">
		<li class="detail-list__row--strong"><span>Total</span><span>{formatPesos(total)}</span></li>
	</ul>

	{#if message}
		<Notice tone="error">{message}</Notice>
	{/if}

	<Button type="submit">{submitLabel}</Button>
</form>

<style>
	.client-label {
		display: block;
		margin-bottom: var(--space-3);
		font: var(--type-label);
		color: var(--text-secondary);
	}

	.client-name {
		font-size: var(--text-base);
		font-weight: var(--weight-bold);
	}

	.client-line {
		margin: 0;
	}
</style>
