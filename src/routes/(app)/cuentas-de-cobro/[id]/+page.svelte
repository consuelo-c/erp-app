<script lang="ts">
	import { resolve } from '$app/paths';
	import { carryVolver, volverSearch } from '#lib/navigation.ts';
	import { page } from '$app/state';
	import { allowedAction } from '#lib/allows.ts';
	import ActionMenu, { type MenuAction } from '#lib/components/ActionMenu.svelte';
	import CopyNotice from '#lib/components/CopyNotice.svelte';
	import { LinkCopier } from '#lib/copy-link.svelte.ts';
	import Badge from '#lib/components/Badge.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import PartialPaymentModal from '#lib/components/PartialPaymentModal.svelte';
	import { ReceivablePdf } from '#lib/pdf-download.svelte.ts';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { formatLongDay } from '#lib/datetime.ts';
	import { formatIdNumber, formatPesos } from '#lib/format.ts';
	import PaymentNotice from '../../PaymentNotice.svelte';
	import PaymentList from '../../PaymentList.svelte';
	import ReachLines from '../../ReachLines.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const receivable = $derived(data.receivable);
	const id = $derived(String(receivable.id));
	const client = $derived(receivable.client);
	const isPaid = $derived(receivable.isVoid || receivable.balance <= 0);
	const hasCredit = $derived(!receivable.isVoid && receivable.balance < 0);

	const isRedirected = $derived('contabilidad' === page.url.searchParams.get('aviso'));

	const linkCopier = new LinkCopier();
	const pdf = new ReceivablePdf(
		() => receivable,
		() => resolve('/(app)/cuentas-de-cobro/[id]/pdf', { id })
	);

	const menuActions: (MenuAction | false)[] = $derived([
		{
			label: 'Imprimir',
			icon: 'printer',
			group: 'view',
			href: resolve('/(app)/cuentas-de-cobro/[id]/impresion', { id }),
			reload: true
		},
		{
			label: 'Descargar PDF',
			icon: 'file-check',
			group: 'view',
			onclick: pdf.ask,
			disabled: pdf.downloader.isBusy,
			reason: pdf.downloader.isBusy ? 'Generando PDF…' : undefined
		},
		!!receivable.publicToken && {
			label: 'Copiar enlace del cliente',
			icon: 'copy',
			group: 'view',
			onclick: () =>
				linkCopier.copy(
					new URL(
						resolve('/mi-cuenta-de-cobro/[token]', { token: String(receivable.publicToken) }),
						page.url.origin
					).href
				)
		},
		allowedAction(
			{
				label: 'Editar',
				icon: 'edit',
				group: 'edit',
				href: carryVolver(resolve('/(app)/cuentas-de-cobro/[id]/editar', { id }), page.url)
			},
			receivable.allows.edit
		),
		allowedAction(
			{
				label: 'Registrar pago',
				icon: 'wallet',
				group: 'money',
				href: `${resolve('/(app)/pagos')}?${new URLSearchParams({ cuenta: id })}`
			},
			receivable.allows.payment
		)
	]);

	const recordedPayment = $derived(
		receivable.payments.find(({ id }) => String(id) === page.url.searchParams.get('pago'))
	);
	const recordedTotal = $derived(
		undefined === recordedPayment
			? undefined
			: {
					...recordedPayment,
					amount: receivable.payments
						.filter(
							(each) =>
								each.id >= recordedPayment.id &&
								each.method === recordedPayment.method &&
								each.movementDate === recordedPayment.movementDate
						)
						.reduce((sum, each) => sum + each.amount, 0)
				}
	);
</script>

<svelte:head>
	<title>Cuenta de cobro Nº {receivable.id} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Cuenta de cobro Nº {receivable.id}" backHref={data.volver}>
			{#snippet actions()}
				<ActionMenu actions={menuActions} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if pdf.downloader.isBusy}
		<div class="lead-notice">
			<Notice tone="info">Generando PDF… Puede tardar unos segundos.</Notice>
		</div>
	{:else if pdf.downloader.error}
		<div class="lead-notice"><Notice tone="error">{pdf.downloader.error}</Notice></div>
	{/if}

	{#if isRedirected && null !== receivable.allows.edit}
		<div class="lead-notice"><Notice tone="info">{receivable.allows.edit}</Notice></div>
	{/if}

	{#if recordedTotal}
		<div class="lead-notice">
			<PaymentNotice payment={recordedTotal} rows={[]} envelope={data.envelope} />
		</div>
	{/if}

	<h2 class="section-title client-name">{client.name}</h2>
	{#if null !== client.documentId}
		<p class="meta document">NIT/C.C. {formatIdNumber(client.documentId)}</p>
	{/if}
	{#if client.address}
		<p class="meta address">{client.address}</p>
	{/if}
	<div class="reach"><ReachLines phone={client.phone} whatsapp={client.whatsapp} /></div>

	<h2 class="section-title">Cuenta de cobro</h2>
	<ul class="detail-list">
		<li class="detail-list__row--plain">
			<span>Fecha del servicio</span><span>{formatLongDay(receivable.serviceDate)}</span>
		</li>
		<li class="detail-list__row--plain">
			<span>Fecha de emisión</span><span>{formatLongDay(receivable.issueDate)}</span>
		</li>
		<li class="detail-list__row--plain">
			<span>Forma de pago</span><span>{receivable.paymentTerms}</span>
		</li>
		<li class="detail-list__row--plain">
			<span>Contabilidad</span>
			<span>
				{#if null === receivable.allows.edit}
					Se puede cambiar hasta el {formatLongDay(receivable.lastOpenDay)}
				{:else}
					{receivable.allows.edit}: ya no se puede editar
				{/if}
			</span>
		</li>
	</ul>

	<h2 class="section-title">Pedidos ({receivable.orders.length})</h2>
	<ul class="detail-list">
		{#each receivable.orders as order (order.id)}
			<li>
				<span>
					<a
						class="tap-link"
						href="{resolve('/(app)/pedidos/[id]', { id: String(order.id) })}{volverSearch(
							page.url
						)}"
					>
						Pedido #{order.id}
					</a>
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
		<li class="detail-list__row--plain">
			<span>Total</span><span>{formatPesos(receivable.total)}</span>
		</li>
		<li class="detail-list__row--plain secondary">
			<span>Pagado</span><span>{formatPesos(receivable.paid)}</span>
		</li>
		<li class="detail-list__row--strong balance">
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
	<CopyNotice notice={linkCopier.notice} />
</Screen>

<PartialPaymentModal
	bind:open={pdf.isConfirmOpen}
	{receivable}
	action="descargar"
	onconfirm={pdf.download}
/>

<style>
	.lead-notice {
		margin-bottom: var(--space-8);
	}

	.client-name {
		margin-bottom: var(--space-2);
	}

	.document,
	.address {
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

	.secondary {
		color: var(--text-secondary);
	}

	.balance {
		font-size: var(--text-xl);
	}

	.settled {
		color: var(--message-success-fg);
	}

	.void {
		color: var(--text-secondary);
	}

	.payments__heading {
		padding-top: var(--space-11);
		margin: 0 0 var(--space-5);
	}

	.payments {
		padding-bottom: var(--space-14);
	}
</style>
