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
	import { addDays, formatCivilDate, formatShortDay } from '#lib/datetime.ts';
	import { getLastOpenDay } from '#lib/receivable-freeze.ts';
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
		figures?: { id: number; paid: number; balance: number }[];
		freezeDay?: number;
		originId?: number;
		layout?: 'single' | 'summary';
	}

	let {
		receivable,
		hint,
		submitLabel,
		cancelHref,
		failure,
		figures = [],
		freezeDay,
		originId,
		layout = 'single'
	}: Props = $props();

	function figuresOf(orderId: number) {
		return figures.find((each) => each.id === orderId);
	}

	const serviceDate = $derived(
		receivable.orders
			.filter((order) => checkedIds.includes(order.id))
			.map((order) => order.eventDate)
			.sort()
			.at(-1)
	);
	const accountingDate = $derived(
		undefined === serviceDate || undefined === freezeDay
			? undefined
			: addDays(getLastOpenDay(serviceDate, freezeDay), 1)
	);
	const balance = $derived(
		receivable.orders
			.filter((order) => checkedIds.includes(order.id) && !order.isCancelled)
			.reduce((sum, order) => sum + (figuresOf(order.id)?.balance ?? order.orderTotal), 0)
	);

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
	{#snippet ordersList()}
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
		<ul class="orders">
			{#each receivable.orders as order (order.id)}
				{@const isOrigin = order.id === originId}
				{@const isLastChecked = 1 === checkedIds.length && order.id === checkedIds[0]}
				{@const money = figuresOf(order.id)}
				<li>
					<label class={['order', isOrigin && 'order--origin']}>
						{#if isOrigin}
							<span class="order__lock" aria-hidden="true">✓</span>
							<input type="hidden" name="orders" value={order.id} />
						{:else}
							<input
								type="checkbox"
								name="orders"
								value={order.id}
								bind:group={checkedIds}
								disabled={isLastChecked}
							/>
							{#if isLastChecked}<input type="hidden" name="orders" value={order.id} />{/if}
						{/if}
						<span class="order__text">
							<span class="order__name">
								<b>Pedido #{order.id}</b>
								{#if isOrigin}<span class="meta">pedido de origen</span>{/if}
								{#if order.isCancelled}<Badge tone="cancelled">Cancelado</Badge>{/if}
								{#if money && 0 >= money.balance}<Badge tone="success">Pagado</Badge>{/if}
							</span>
							<span class="meta">Evento {formatShortDay(order.eventDate)}</span>
						</span>
						<span class="order__figures">
							<span><span class="meta">Total</span>{formatPesos(order.orderTotal)}</span>
							<span><span class="meta">Pagado</span>{formatPesos(money?.paid ?? 0)}</span>
							<span class="order__balance">
								<span class="meta">Saldo</span><b>{formatPesos(money?.balance ?? order.orderTotal)}</b>
							</span>
						</span>
					</label>
				</li>
			{/each}
		</ul>
	</Choice>
	{/snippet}

	{#snippet summary()}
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
		<li class="detail-list__row--plain"><span>Total</span><span>{formatPesos(total)}</span></li>
		<li class="detail-list__row--strong"><span>Saldo</span><span>{formatPesos(balance)}</span></li>
	</ul>
	{#if serviceDate}
		<p class="meta preview">
			Fecha del servicio {formatCivilDate(serviceDate)} (el último evento)
			{#if accountingDate} · En contabilidad desde el {formatShortDay(accountingDate)}: después ya no
				se puede editar{/if}
		</p>
	{/if}

	<div class="screen__action">
		<Button href={cancelHref} variant="secondary">Cancelar</Button>
		<Button type="submit">{submitLabel}</Button>
	</div>
	{/snippet}

	{#if 'summary' === layout}
		<div class="split">
			<div class="form-stack">{@render ordersList()}</div>
			<aside class="side form-stack">{@render summary()}</aside>
		</div>
	{:else}
		{@render ordersList()}
		{@render summary()}
	{/if}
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

	/* stylelint-disable */
	.orders {
		padding: 0;
		margin: 0;
		list-style: none;
	}

	.order {
		display: grid;
		grid-template-columns: 24px 1fr;
		gap: var(--space-2) var(--space-4);
		align-items: start;
		min-height: 44px;
		padding: var(--space-4) 0;
		cursor: pointer;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.order input[type='checkbox'] {
		width: 22px;
		height: 22px;
		margin: 2px 0 0;
	}

	.order--origin {
		cursor: default;
	}

	.order__lock {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		font-size: 14px;
		color: var(--text-secondary);
		background: var(--surface-subtle);
		border: var(--border-w) solid var(--border-default);
		border-radius: 4px;
	}

	.order__name {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: center;
	}

	.order__text {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.order__figures {
		display: flex;
		grid-column: 2;
		gap: var(--space-6);
		font-variant-numeric: tabular-nums;
	}

	.order__figures > span {
		display: flex;
		flex-direction: column;
	}

	.order__figures .meta {
		font-size: var(--text-sm);
	}

	.preview {
		margin: 0;
	}

	@container (width >= 1024px) {
		.order {
			grid-template-columns: 24px 1fr auto;
			align-items: center;
		}

		.order__figures {
			grid-column: 3;
		}

		.order__figures > span {
			min-width: 96px;
			align-items: flex-end;
		}

		.split {
			display: grid;
			grid-template-columns: minmax(0, 1.6fr) minmax(280px, 1fr);
			gap: var(--space-12);
			align-items: start;
		}

		.side {
			position: sticky;
			top: var(--space-6);
			padding: var(--space-6);
			background: var(--surface-subtle);
			border-radius: var(--radius-input);
		}
	}
</style>
