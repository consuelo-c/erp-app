<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ActionMenu, { type MenuAction } from '$lib/components/ActionMenu.svelte';
	import Badge from '$lib/components/Badge.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import { formatLongDay } from '$lib/datetime';
	import { formatIdNumber, formatPesos } from '$lib/format';
	import { CASH_CONCEPT_LABELS } from '$lib/labels';
	import PaymentList from '../../PaymentList.svelte';
	import ReachLines from '../../ReachLines.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const receivable = $derived(data.receivable);
	const id = $derived(String(receivable.id));
	const client = $derived(receivable.client);
	// «Anulada» reads in place of the balance: every order is cancelled, so it takes no payment.
	const isPaid = $derived(receivable.isVoid || receivable.balance <= 0);
	const hasCredit = $derived(!receivable.isVoid && receivable.balance < 0);

	// The header's «…» menu. Imprimir is a full load: a stylesheet stays once a route loaded it, and
	// a half-letter printout's @page would otherwise size this one. A payment while there's a balance.
	const menuActions: (MenuAction | false)[] = $derived([
		{
			label: 'Imprimir',
			icon: 'printer',
			href: resolve('/(app)/cuentas-de-cobro/[id]/impresion', { id }),
			reload: true
		},
		{ label: 'Editar', icon: 'edit', href: resolve('/(app)/cuentas-de-cobro/[id]/editar', { id }) },
		!isPaid && {
			label: 'Registrar pago',
			icon: 'wallet',
			href: resolve('/(app)/cuentas-de-cobro/[id]/pago', { id })
		}
	]);

	// Set by the payment entry's redirect: the payment just recorded, its receipt in Caja.
	const recordedPayment = $derived(
		receivable.payments.find(({ id }) => String(id) === page.url.searchParams.get('pago'))
	);
</script>

<svelte:head>
	<title>Cuenta de cobro Nº {receivable.id} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader
			title="Cuenta de cobro Nº {receivable.id}"
			backHref={resolve('/cuentas-de-cobro')}
		>
			{#snippet actions()}
				<ActionMenu actions={menuActions} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if recordedPayment}
		<div class="lead-notice">
			<Notice tone="success">
				Pago registrado: {CASH_CONCEPT_LABELS[recordedPayment.concept]} · {formatPesos(
					recordedPayment.amount
				)}
			</Notice>
		</div>
	{/if}

	<h2 class="section-title client-name">{client.name}</h2>
	{#if null !== client.documentId}
		<p class="meta document">NIT/C.C. {formatIdNumber(client.documentId)}</p>
	{/if}
	<div class="reach"><ReachLines phone={client.phone} whatsapp={client.whatsapp} /></div>

	<h2 class="section-title">Cuenta de cobro</h2>
	<ul class="detail-list">
		<li class="detail-list__row--plain">
			<span>Fecha de emisión</span><span>{formatLongDay(receivable.issueDate)}</span>
		</li>
		<li class="detail-list__row--plain">
			<span>Forma de pago</span><span>{receivable.paymentTerms}</span>
		</li>
	</ul>

	<h2 class="section-title">Pedidos ({receivable.orders.length})</h2>
	<ul class="detail-list">
		{#each receivable.orders as order (order.id)}
			<li>
				<span>
					<a href={resolve('/(app)/pedidos/[id]', { id: String(order.id) })}>Pedido #{order.id}</a>
					{#if order.isCancelled}
						<Badge tone="cancelled">Cancelado</Badge>
					{/if}
				</span>
				<span class="order-money">
					{formatPesos(order.orderTotal)}
					<span class="meta">{formatLongDay(order.eventDate)}</span>
				</span>
			</li>
		{/each}
	</ul>

	<h2 class="section-title">Totales</h2>
	<ul class="detail-list">
		<li class="detail-list__row--strong">
			<span>Total</span><span>{formatPesos(receivable.total)}</span>
		</li>
		<li class="detail-list__row--plain">
			<span>Pagado</span><span>{formatPesos(receivable.paid)}</span>
		</li>
		<li class="detail-list__row--strong">
			<span>{hasCredit ? 'Saldo a favor' : 'Saldo'}</span>
			{#if receivable.isVoid}
				<span class="void">Anulada</span>
			{:else if hasCredit}
				<span class="settled">{formatPesos(-receivable.balance)}</span>
			{:else if isPaid}
				<span class="settled">Pagado</span>
			{:else}
				<span>{formatPesos(receivable.balance)}</span>
			{/if}
		</li>
	</ul>

	<h2 class="section-title payments__heading">Pagos</h2>
	<div class="payments">
		<PaymentList payments={receivable.payments} readsCashBook={data.readsCashBook} />
	</div>
</Screen>

<style>
	.lead-notice {
		margin-bottom: var(--space-8);
	}

	.client-name {
		margin-bottom: var(--space-2);
	}

	.document {
		margin: 0;
	}

	.reach {
		margin-bottom: var(--space-8);
	}

	.order-money {
		text-align: right;
	}

	.order-money .meta {
		display: block;
	}

	.settled {
		color: var(--success-fg);
	}

	.void {
		color: var(--text-secondary);
	}

	/* Room above «Pagos» and below its list, so the screen's end doesn't feel cut off. */
	.payments__heading {
		padding-top: var(--space-11);
		margin: 0 0 var(--space-5);
	}

	.payments {
		padding-bottom: var(--space-14);
	}
</style>
