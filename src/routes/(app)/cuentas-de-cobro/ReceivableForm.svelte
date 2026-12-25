<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Choice from '#lib/components/Choice.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Input from '#lib/components/Input.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import { formatCivilDate } from '#lib/datetime.ts';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { formatIdNumber, formatPesos } from '#lib/format.ts';
	import type { ReceivableForm } from '#lib/server/services/receivables.ts';
	import { singleReach } from '#lib/whatsapp.ts';

	interface Props {
		receivable: ReceivableForm;
		hint: string;
		submitLabel: string;
		cancelHref: string;
		failure?: { message: string; errors: Record<string, string> } | null;
	}

	let { receivable, hint, submitLabel, cancelHref, failure }: Props = $props();

	const client = $derived(receivable.client);
	const linkedOrderIds = $derived(receivable.linkedOrderIds);
	const reach = $derived(singleReach(client.phone, client.whatsapp));
	const errors = createFormErrors(() => failure);
	provideFormErrors(errors);

	let checkedIds = $derived(receivable.checkedOrderIds);
	const total = $derived(
		receivable.orders
			.filter((order) => checkedIds.includes(order.id) && !order.isCancelled)
			.reduce((sum, order) => sum + order.orderTotal, 0)
	);

	const keepValues: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false });
		};
	};
</script>

<UnsavedChangesGuard form="receivable" />

<form
	id="receivable"
	class="form-stack"
	method="POST"
	novalidate
	use:enhance={withBannerScroll(keepValues)}
>
	<FormBanner message={errors.banner} />
	<div>
		<span class="client-label">Cliente</span>
		<div class="client-name">{client.name}</div>
		{#if null !== client.documentId}
			<p class="meta client-line">NIT/C.C. {formatIdNumber(client.documentId)}</p>
		{/if}
		{#if reach}
			<p class="meta client-line">{reach.text}</p>
		{/if}
		{#if 1 === linkedOrderIds.length}
			<p class="meta client-help">
				Para cambiar el cliente, edite el <a
					href={resolve('/(app)/pedidos/[id]/editar', { id: String(linkedOrderIds[0]) })}
				>
					pedido #{linkedOrderIds[0]}
				</a>
			</p>
		{:else if 1 < linkedOrderIds.length}
			<p class="meta client-help">
				Para cambiar el cliente: deje un solo pedido en esta cuenta, cambie el cliente de ese pedido
				(la cuenta lo sigue), corrija los demás pedidos y vuelva a agregarlos.
			</p>
		{/if}
	</div>

	{#if null === client.documentId}
		<Notice tone="warning">
			⚠ <a href={resolve('/(app)/contactos/[id]', { id: String(client.contactId) })}>
				Este cliente no tiene cédula ni NIT
			</a>: la cuenta de cobro sale sin documento.
		</Notice>
	{/if}

	<Choice legend="Pedidos" layout="none" {hint} error={errors.of('orders')}>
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
				{#if isLastChecked}
					<input type="hidden" name="orders" value={order.id} />
				{/if}
			{/each}
		</div>
	</Choice>

	<Field label="Forma de pago" id="payment_terms" error={errors.of('payment_terms')}>
		<Input
			id="payment_terms"
			name="payment_terms"
			value={receivable.paymentTerms}
			required
			aria-invalid={undefined !== errors.of('payment_terms')}
		/>
	</Field>

	<ul class="detail-list">
		<li class="detail-list__row--strong"><span>Total</span><span>{formatPesos(total)}</span></li>
	</ul>

	<div class="screen__action">
		<Button href={cancelHref} variant="secondary">Cancelar</Button>
		<Button type="submit">{submitLabel}</Button>
	</div>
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

	.client-help {
		margin: var(--space-3) 0 0;
	}
</style>
