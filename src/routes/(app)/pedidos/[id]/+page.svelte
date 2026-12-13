<script lang="ts">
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
	import Modal from '$lib/components/Modal.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import { formatInstant } from '$lib/datetime';
	import { formatBalance } from '$lib/format';
	import { ORDER_STATUS_LABELS, RESPONSIBLE_PARTY_LABELS } from '$lib/labels';
	import { holdsAnyRole, POLICIES } from '$lib/roles';
	import type { Incident, ResponsibleParty } from '$lib/server/services/incidents';
	import OrderDetail from '../../OrderDetail.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const order = $derived(data.order);
	const id = $derived(String(order.id));
	const incidentMoney = $derived(
		(['depositReceived', 'balance', 'owedToClient'] as const).flatMap((kind) =>
			order.money.rows.filter((row) => kind === row.kind)
		)
	);

	const allows = $derived(order.allows);

	let isCancelOpen = $state(false);
	let isAddNoteOpen = $state(false);
	let reason = $state('');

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
			? 'El transporte y el total son lo que se le cobra al cliente, no pagos recibidos. Registra el pago con «Cobrar o devolver», en el menú «…».'
			: 'El transporte, el depósito y el total son lo que se le cobra al cliente, no pagos recibidos. Registra con «Cobrar o devolver», en el menú «…», el pago del pedido y el depósito de garantía.'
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
				label: 'Cobrar o devolver',
				icon: 'wallet',
				href: `${resolve('/(app)/pagos')}?${new URLSearchParams({
					pedido: id,
					volver: resolve('/(app)/pedidos/[id]', { id })
				})}`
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

	<OrderDetail
		{order}
		orderHref={(orderId) => resolve('/(app)/pedidos/[id]', { id: String(orderId) })}
		canOpenReceivables={holdsAnyRole(data.roles, POLICIES.receivables)}
		envelope={data.envelope}
		incidents={data.incidents}
		incidentCards={{
			correctHref: (incident) =>
				resolve('/(app)/despachos/[id]/novedad/[incidentId]', {
					id: String(order.id),
					incidentId: String(incident.id)
				}),
			reverseMessage: form?.reverseMessage,
			buttonSize: 'sm',
			onassign: startAssign,
			showMoney: true
		}}
		productSubline="list"
		pedidos={{ readsCashBook: data.readsCashBook }}
		bind:isAddNoteOpen
		addNoteMessage={form?.addNoteMessage}
		changeNoteMessage={form?.changeNoteMessage}
	>
		{#snippet leadNotices()}
			{#if null !== savedNotice}
				<div class="lead-notice saved">
					<Notice tone="success">Pedido guardado con éxito</Notice>
					{#if isJustCreated}
						<Notice tone="info">{amountsNotPayments}</Notice>
					{/if}
				</div>
			{/if}
		{/snippet}
		{#snippet trailingNotices()}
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

			{#if order.cancellation}
				<div class="lead-notice">
					<Notice tone="info">
						Cancelado el {formatInstant(order.cancellation.cancelledAt)} por {order.cancellation
							.cancelledBy}: {order.cancellation.reason}. Se pueden seguir registrando pagos.
					</Notice>
				</div>
			{/if}
		{/snippet}
	</OrderDetail>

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
	.badges {
		display: flex;
		flex: none;
		gap: var(--space-3);
	}

	.saved {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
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
