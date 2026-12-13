<script lang="ts">
	import MoneyLines from '$lib/components/MoneyLines.svelte';
	import MoneyRows from '$lib/components/MoneyRows.svelte';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { enhance } from '$app/forms';
	import { afterNavigate, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { allowedAction } from '$lib/allows';
	import ActionMenu, { type MenuAction } from '$lib/components/ActionMenu.svelte';
	import Badge, { ORDER_STATUS_TONES } from '$lib/components/Badge.svelte';
	import Button from '$lib/components/Button.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import Field from '$lib/components/Field.svelte';
	import IconButton from '$lib/components/IconButton.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import { mapsHref } from '$lib/maps';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import { readTripTime, type TripTime } from '$lib/franja';
	import { formatInstant, formatLongDay, formatShortDay } from '$lib/datetime';
	import { formatBalance, formatPesos } from '$lib/format';
	import {
		CASH_CONCEPT_LABELS,
		DELIVERY_METHOD_LABELS,
		ORDER_STATUS_LABELS,
		RESPONSIBLE_PARTY_LABELS,
		RETURN_METHOD_LABELS
	} from '$lib/labels';
	import { discountLabel, sortLinesByName } from '$lib/orders';
	import type { Incident, ResponsibleParty } from '$lib/server/services/incidents';
	import type { Carrier } from '$lib/server/services/orders';
	import { singleReach } from '$lib/whatsapp';
	import IncidentCards from '../../IncidentCards.svelte';
	import ClientObservations from '../../ClientObservations.svelte';
	import NoteThread from '../../NoteThread.svelte';
	import PaymentList from '../../PaymentList.svelte';
	import ReachLines from '../../ReachLines.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const order = $derived(data.order);
	const id = $derived(String(order.id));
	const delivery = $derived(order.delivery);
	const pickup = $derived(order.pickup);
	const incidentMoney = $derived(
		(['depositReceived', 'balance', 'owedToClient'] as const).flatMap((kind) =>
			order.money.rows.filter((row) => kind === row.kind)
		)
	);

	const allows = $derived(order.allows);
	const isPickupElsewhere = $derived(
		delivery.address_1 !== pickup.address_1 || delivery.address_2 !== pickup.address_2
	);

	let isCancelOpen = $state(false);
	let isAddNoteOpen = $state(false);
	let reason = $state('');

	function tripWhen(date: string, trip: TripTime): string {
		return `${formatShortDay(date)} · ${readTripTime(trip).text}`;
	}

	let keptSave = $state<string | null>(null);
	afterNavigate(({ to }) => {
		keptSave = to?.url.searchParams.get('guardado') ?? null;
		if (null !== keptSave) {
			replaceState(resolve('/(app)/pedidos/[id]', { id: String(order.id) }), {});
		}
	});
	const savedNotice = $derived(page.url.searchParams.get('guardado') ?? keptSave);

	const isJustCreated = $derived('nuevo' === savedNotice);
	const amountsNotPayments = $derived(
		0 === order.depositAmount
			? 'El transporte y el total son lo que se le cobra al cliente, no pagos recibidos. Registra el pago con «Registrar pago», en el menú «…».'
			: 'El transporte, el depósito y el total son lo que se le cobra al cliente, no pagos recibidos. Registra con «Registrar pago», en el menú «…», el pago del pedido y, aparte, el depósito de garantía.'
	);

	const recordedPayment = $derived(
		order.payments.find((payment) => String(payment.id) === page.url.searchParams.get('pago'))
	);

	let selected = $state<Incident | null>(null);
	let isAssignOpen = $state(false);
	let party = $state<ResponsibleParty>('UNDETERMINED');
	const parties = Object.entries(RESPONSIBLE_PARTY_LABELS) as [ResponsibleParty, string][];

	function startAssign(incident: Incident) {
		selected = incident;
		party = incident.responsibleParty;
		isAssignOpen = true;
	}

	let copyNotice = $state<string | null>(null);
	let copyTimer: ReturnType<typeof setTimeout> | undefined;

	async function copyClientLink(token: string) {
		const link = new URL(resolve('/mi-pedido/[token]', { token }), page.url.origin);
		try {
			await navigator.clipboard.writeText(link.href);
			copyNotice = 'Enlace copiado';
		} catch {
			copyNotice = 'No se pudo copiar el enlace';
		}
		clearTimeout(copyTimer);
		copyTimer = setTimeout(() => (copyNotice = null), 3000);
	}

	function startCancel() {
		reason = '';
		isCancelOpen = true;
	}

	const menuActions: (MenuAction | false)[] = $derived([
		{
			label: 'Imprimir',
			icon: 'printer',
			href: resolve('/(app)/pedidos/[id]/impresion', { id })
		},
		{ label: 'Historial', icon: 'file', href: resolve('/(app)/pedidos/[id]/historial', { id }) },
		!!data.publicToken &&
			allowedAction(
				{
					label: 'Copiar enlace del cliente',
					icon: 'copy',
					onclick: () => data.publicToken && copyClientLink(data.publicToken)
				},
				allows.clientLink
			),
		allowedAction(
			{
				label: 'Ver en Despachos',
				icon: 'truck',
				href: resolve('/(app)/despachos/[id]', { id })
			},
			allows.despachos
		),
		allowedAction(
			{ label: 'Editar', icon: 'edit', href: resolve('/(app)/pedidos/[id]/editar', { id }) },
			allows.edit
		),
		allowedAction(
			{
				label: 'Crear extensión',
				icon: 'calendar-plus',
				href: resolve('/(app)/pedidos/[id]/extension', { id })
			},
			allows.extend
		),
		{
			label: 'Cotizar de nuevo',
			icon: 'repeat',
			href: `${resolve('/(app)/cotizaciones/nueva')}?pedido=${id}`
		},
		allowedAction(
			{
				label: 'Registrar lo cobrado',
				icon: 'wallet',
				href: resolve('/(app)/pedidos/[id]/cobrado', { id })
			},
			allows.collect
		),
		allowedAction(
			{
				label: 'Registrar devolución',
				icon: 'wallet',
				href: resolve('/(app)/pedidos/[id]/devolucion', { id })
			},
			allows.refund
		),
		allowedAction(
			{
				label: 'Registrar pago',
				icon: 'wallet',
				href: resolve('/(app)/pedidos/[id]/pago', { id })
			},
			allows.payment
		),
		allowedAction(
			{
				label: 'Emitir cuenta de cobro',
				icon: 'receipt',
				href: `${resolve('/(app)/cuentas-de-cobro/nueva')}?pedido=${id}`
			},
			allows.receivable
		),
		{ label: 'Agregar nota', icon: 'sticky-note', onclick: () => (isAddNoteOpen = true) },
		allowedAction({ label: 'Cancelar pedido', icon: 'ban', onclick: startCancel }, allows.cancel)
	]);

	function closeOnSuccess(close: () => void): SubmitFunction {
		return () =>
			async ({ result, update }) => {
				if ('success' === result.type) {
					close();
				}
				await update({ reset: false });
			};
	}
</script>

<svelte:head>
	<title>Pedido #{order.id} · Banquetes Consuelo C</title>
</svelte:head>

{#snippet carrierRow(carrier: Carrier)}
	{@const reach = singleReach(carrier.phone, carrier.whatsapp)}
	<li class="detail-list__row--plain">
		<span>Transportador</span>
		<span>
			{carrier.name}{#if reach}
				·
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- an external wa.me link -->
				<a href={reach.href}>{reach.text}</a>{/if}
		</span>
	</li>
{/snippet}

{#snippet address(line1: string, line2: string | null)}
	<span class="address">
		<span>
			{line1}
			{#if line2}<span class="meta">{line2}</span>{/if}
		</span>
		<IconButton
			icon="pin"
			size="lg"
			label="Abrir en Google Maps"
			href={mapsHref(line1)}
			target="_blank"
			rel="noopener"
		/>
	</span>
{/snippet}

{#snippet receivableLink(id: number, text: string)}
	<a href={resolve('/(app)/cuentas-de-cobro/[id]', { id: String(id) })}>{text}</a>
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Pedido #{order.id}" backHref={resolve('/pedidos')}>
			{#snippet actions()}
				<span class="badges">
					<Badge tone={ORDER_STATUS_TONES[order.status]}>{ORDER_STATUS_LABELS[order.status]}</Badge>
					{#if order.hasIncident}
						<Badge tone="error">Con novedad</Badge>
					{/if}
				</span>
				<ActionMenu actions={menuActions} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if null !== savedNotice}
		<div class="lead-notice saved">
			<Notice tone="success">Pedido guardado con éxito</Notice>
			{#if isJustCreated}
				<Notice tone="info">{amountsNotPayments}</Notice>
			{/if}
		</div>
	{/if}

	{#if recordedPayment}
		<div class="lead-notice">
			<Notice tone="success">
				Pago registrado: {CASH_CONCEPT_LABELS[recordedPayment.concept]} · {formatPesos(
					Math.abs(recordedPayment.amount)
				)}
			</Notice>
		</div>
	{/if}

	{#each order.shortages as shortage (shortage.productId)}
		<div class="lead-notice">
			<Notice tone="warning">Faltan {shortage.short} {shortage.name} para estas fechas</Notice>
		</div>
	{/each}

	{#if order.parentOrderId}
		<div class="lead-notice">
			<Notice tone="info">
				Extensión del pedido
				<a href={resolve('/(app)/pedidos/[id]', { id: String(order.parentOrderId) })}>
					#{order.parentOrderId}
				</a>
			</Notice>
		</div>
	{/if}

	{#if data.quoteId}
		<div class="lead-notice">
			<Notice tone="info">
				Desde la cotización
				<a href={resolve('/(app)/cotizaciones/[id]', { id: String(data.quoteId) })}>
					#{data.quoteId}
				</a>
			</Notice>
		</div>
	{/if}

	{#if null !== order.receivableId}
		<div class="lead-notice">
			<Notice tone="info">
				{@render receivableLink(order.receivableId, `Cuenta de cobro Nº ${order.receivableId}`)}
			</Notice>
		</div>
	{/if}

	{#if order.cancellation}
		<div class="lead-notice">
			<Notice tone="info">
				Cancelado el {formatInstant(order.cancellation.cancelledAt)} por {order.cancellation
					.cancelledBy}: {order.cancellation.reason}. Se pueden seguir registrando pagos.
			</Notice>
		</div>
	{/if}

	<h2 class="section-title client">{order.client.name}</h2>
	<div class="reach">
		<ReachLines phone={order.client.phone} whatsapp={order.client.whatsapp} />
	</div>
	<div class="delivery-address">{@render address(delivery.address_1, delivery.address_2)}</div>

	{#if order.extensions.length}
		<h2 class="section-title">Extensiones</h2>
		<ul class="detail-list">
			{#each order.extensions as extension (extension.id)}
				<li>
					<a href={resolve('/(app)/pedidos/[id]', { id: String(extension.id) })}>
						#{extension.id} · {formatShortDay(extension.deliveryDate)} – {formatShortDay(
							extension.pickupDate
						)}
					</a>
					<Badge tone={ORDER_STATUS_TONES[extension.status]}>
						{ORDER_STATUS_LABELS[extension.status]}
					</Badge>
				</li>
			{/each}
		</ul>
	{/if}

	<h2 class="section-title">Entrega y recogida</h2>
	<ul class="detail-list">
		<li><span>↑ Entrega</span><span>{tripWhen(order.deliveryDate, delivery)}</span></li>
		<li class="detail-list__row--plain">
			<span>Método de entrega</span><span>{DELIVERY_METHOD_LABELS[delivery.method]}</span>
		</li>
		{#if delivery.carrier}
			{@render carrierRow(delivery.carrier)}
		{/if}
		<li><span>↓ Recogida</span><span>{tripWhen(order.pickupDate, pickup)}</span></li>
		<li class="detail-list__row--plain">
			<span>Método de retorno</span><span>{RETURN_METHOD_LABELS[pickup.method]}</span>
		</li>
		{#if pickup.carrier}
			{@render carrierRow(pickup.carrier)}
		{/if}
		{#if isPickupElsewhere}
			<li class="detail-list__row--plain">
				<span>Dirección de recogida</span>
				{@render address(pickup.address_1, pickup.address_2)}
			</li>
		{/if}
		<li class="detail-list__row--plain">
			<span>Días cobrados</span><span>{order.rentalDays}</span>
		</li>
	</ul>

	<h2 class="section-title">Evento</h2>
	<ul class="detail-list">
		<li><span>Fecha del evento</span><span>{formatLongDay(order.eventDate)}</span></li>
	</ul>

	<ClientObservations observations={order.observations} />

	<h2 class="section-title">Productos ({order.items.length})</h2>
	<ul class="detail-list">
		{#each sortLinesByName(order.items) as item (item.product_id)}
			<li class="detail-list__row--plain">
				<span>
					{item.name} <b>× {item.qty}</b>
					<span class="meta">
						Lista {formatPesos(item.list_price)} · Cobrado {formatPesos(item.unit_price)}
					</span>
				</span>
				<span>{formatPesos(item.line_total)}</span>
			</li>
		{/each}
	</ul>

	<h2 class="section-title">Totales</h2>
	<ul class="detail-list">
		<li class="detail-list__row--plain">
			<span>Subtotal</span><span>{formatPesos(order.itemsTotal)}</span>
		</li>
		<li class="detail-list__row--plain">
			<span>{discountLabel(order)}</span>
			<span>{0 === order.discount ? formatPesos(0) : `−${formatPesos(order.discount)}`}</span>
		</li>
		<li class="detail-list__row--plain">
			<span>Transporte</span><span>{formatPesos(order.transportCost)}</span>
		</li>
		<MoneyRows rows={order.money.rows} linkedReceivableId={order.receivableId} />
	</ul>
	<MoneyLines
		order={{
			status: order.status,
			receivableId: order.receivableId,
			toCollect: order.money.toCollect,
			depositToReturn: order.money.depositToReturn
		}}
	/>

	{#if data.incidents.length}
		<h2 class="section-title" id="novedades">Novedades ({data.incidents.length})</h2>
		<p class="meta incidents__money">
			{incidentMoney.map((row) => `${row.label} ${formatBalance(row.amount ?? 0)}`).join(' · ')}
		</p>
		<IncidentCards
			incidents={data.incidents}
			correctHref={(incident) =>
				resolve('/(app)/despachos/[id]/novedad/[incidentId]', {
					id: String(order.id),
					incidentId: String(incident.id)
				})}
			reverseMessage={form?.reverseMessage}
			buttonSize="sm"
			onassign={startAssign}
		/>
	{/if}

	<h2 class="section-title payments__heading">Pagos</h2>
	<div class="payments">
		<PaymentList payments={order.payments} readsCashBook={data.readsCashBook} />
	</div>

	<NoteThread
		notes={order.notes}
		bind:isAddOpen={isAddNoteOpen}
		addMessage={form?.addNoteMessage}
		changeMessage={form?.changeNoteMessage}
	/>

	{#if copyNotice}
		<p class="copy-notice" role="status">{copyNotice}</p>
	{/if}
</Screen>

{#if null === allows.cancel}
	<Modal
		bind:open={isCancelOpen}
		title="Cancelar pedido #{order.id}"
		body="El pedido queda cancelado y solo de lectura; se pueden seguir registrando pagos. Para reservarlo otra vez, «Cotizar de nuevo»."
	>
		<form
			id="cancel"
			method="POST"
			action="?/cancelar"
			use:enhance={closeOnSuccess(() => (isCancelOpen = false))}
		>
			<Field label="Motivo" id="cancel-reason" error={form?.cancelMessage}>
				<textarea
					class="reason"
					id="cancel-reason"
					name="reason"
					rows="3"
					placeholder="Ej. El cliente aplazó el evento"
					aria-invalid={form?.cancelMessage ? 'true' : undefined}
					required
					bind:value={reason}></textarea>
			</Field>
		</form>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (isCancelOpen = false)}>
				Volver
			</Button>
			<Button type="submit" form="cancel" size="md" disabled={'' === reason.trim()}>
				Cancelar pedido
			</Button>
		{/snippet}
	</Modal>
{/if}

{#if selected}
	{@const incident = selected}
	<Modal bind:open={isAssignOpen} title="Responsable de la novedad">
		{#snippet body()}
			{#each incidentMoney as row, index (row.kind)}{#if 0 < index}
					·
				{/if}{row.label} <b>{formatBalance(row.amount ?? 0)}</b>{/each}. Si no fue el cliente, el
			depósito no se retiene.
		{/snippet}
		<form
			id="assign"
			class="form-stack"
			method="POST"
			action="?/responsable"
			use:enhance={closeOnSuccess(() => (isAssignOpen = false))}
		>
			<input type="hidden" name="id" value={incident.id} />
			<div class="chip-row" role="radiogroup" aria-label="Responsable">
				{#each parties as [value, label] (value)}
					<Chip
						type="radio"
						name="responsible_party"
						{value}
						{label}
						checked={party === value}
						onchange={() => (party = value)}
					/>
				{/each}
			</div>
			{#if form?.assignMessage}
				<Notice tone="error">{form.assignMessage}</Notice>
			{/if}
		</form>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (isAssignOpen = false)}>
				Cancelar
			</Button>
			<Button type="submit" form="assign" size="md">Guardar</Button>
		{/snippet}
	</Modal>
{/if}

<style>
	p {
		margin: 0;
	}

	.badges {
		display: flex;
		flex: none;
		gap: var(--space-3);
	}

	.lead-notice {
		margin-bottom: var(--space-8);
	}

	.saved {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.client {
		margin-bottom: var(--space-2);
	}

	.address {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		line-height: 1.35;
		color: var(--link);
		text-align: left;
	}

	.address > span {
		color: var(--text-body);
	}

	.address .meta {
		display: block;
		font-weight: var(--weight-regular);
	}

	.delivery-address {
		margin: var(--space-3) 0 var(--space-11);
	}

	.payments__heading {
		padding-top: var(--space-11);
		margin: 0 0 var(--space-5);
	}

	.payments {
		padding-bottom: var(--space-11);
	}

	.copy-notice {
		position: sticky;
		bottom: 0;
		padding: var(--space-6) var(--space-7);
		margin-top: var(--space-8);
		font: var(--weight-semibold) var(--text-base) / 1.3 var(--font-sans);
		color: var(--surface-card);
		text-align: center;
		background: var(--text-body);
		border-radius: var(--radius-input);
		box-shadow: var(--shadow-dialog);
	}

	.detail-list .meta {
		display: block;
	}

	.incidents__money {
		margin-bottom: var(--space-6);
	}

	.reason {
		box-sizing: border-box;
		width: 100%;
		padding: var(--space-6) var(--space-7);
		margin: 0;
		font: var(--type-input);
		color: var(--text-body);
		resize: vertical;
		outline: none;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-input);
	}

	.reason:focus-visible {
		border-color: var(--border-strong);
	}
</style>
