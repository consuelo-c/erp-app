<script lang="ts">
	import Textarea from '#lib/components/Textarea.svelte';
	import type { SubmitFunction } from '$app/forms';
	import { enhance } from '$app/forms';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { allowedAction } from '#lib/allows.ts';
	import { carryVolver, volverSearch, withVolver } from '#lib/navigation.ts';
	import ActionMenu, { type MenuAction } from '#lib/components/ActionMenu.svelte';
	import Badge, { ORDER_STATUS_TONES } from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { formatInstant } from '#lib/datetime.ts';
	import { createMessageErrors } from '#lib/form-errors.svelte.ts';
	import { ORDER_STATUS_LABELS } from '#lib/labels.ts';
	import { holdsAnyRole, POLICIES } from '#lib/roles.ts';
	import CorrectStatusSheet from '../../CorrectStatusSheet.svelte';
	import OrderDetail from '../../OrderDetail.svelte';
	import NextStep from '#lib/components/NextStep.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const order = $derived(data.order);
	const id = $derived(String(order.id));

	const allows = $derived(order.allows);

	const cancel = createMessageErrors('reason', 'cancelMessage', () => form?.cancelMessage);

	let isCancelOpen = $state(false);
	let isAddNoteOpen = $state(false);
	let isCorrectOpen = $state(false);
	let reason = $state('');

	let keptSave = $state<string | null>(null);
	afterNavigate(({ shallow, to }) => {
		if (shallow) {
			return;
		}
		keptSave = to?.url.searchParams.get('guardado') ?? null;
		if (null !== keptSave) {
			void goto(resolve('/(app)/pedidos/[id]', { id: String(order.id) }), {
				shallow: true,
				replace: true,
				state: {}
			});
		}
	});
	const savedNotice = $derived(page.url.searchParams.get('guardado') ?? keptSave);

	const isJustCreated = $derived('nuevo' === savedNotice);
	const amountsNotPayments = $derived(
		0 === order.depositAmount
			? 'El transporte y el total son lo que se le cobra al cliente, no pagos recibidos. Registra el pago con «Cobrar o devolver», en el menú «…».'
			: 'El transporte, el depósito y el total son lo que se le cobra al cliente, no pagos recibidos. Registra con «Cobrar o devolver», en el menú «…», el pago del pedido y el depósito de garantía.'
	);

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
		cancel.reset();
		isCancelOpen = true;
	}

	const reportHref = $derived(
		`${resolve('/(app)/novedades/nueva')}?${new URLSearchParams({
			pedido: id,
			volver: resolve('/(app)/pedidos/[id]', { id })
		})}`
	);

	const hasMoneyToMove = $derived(0 < order.money.toCollect || 0 < order.money.depositToReturn);
	const paymentStep = $derived(
		hasMoneyToMove &&
			allowedAction(
				{
					label: 'Cobrar o devolver',
					icon: 'wallet',
					group: 'money',
					href: `${resolve('/(app)/pagos')}?${new URLSearchParams({
						pedido: id,
						volver: carryVolver(resolve('/(app)/pedidos/[id]', { id }), page.url)
					})}`
				},
				allows.payment
			)
	);

	const menuActions: (MenuAction | false)[] = $derived([
		{
			label: 'Imprimir',
			icon: 'printer',
			group: 'view',
			href: resolve('/(app)/pedidos/[id]/impresion', { id })
		},
		{
			label: 'Historial',
			icon: 'file',
			group: 'view',
			href: resolve('/(app)/pedidos/[id]/historial', { id })
		},
		!!data.publicToken &&
			allowedAction(
				{
					label: 'Copiar enlace del cliente',
					icon: 'copy',
					group: 'view',
					onclick: () => data.publicToken && copyClientLink(data.publicToken)
				},
				allows.clientLink
			),
		allowedAction(
			{
				label: 'Ver en Despachos',
				icon: 'truck',
				group: 'view',
				href: withVolver(resolve('/(app)/despachos/[id]', { id }), page.url)
			},
			allows.despachos
		),
		allowedAction(
			{
				label: 'Editar',
				icon: 'edit',
				group: 'edit',
				href: carryVolver(resolve('/(app)/pedidos/[id]/editar', { id }), page.url)
			},
			allows.edit
		),
		allowedAction(
			{
				label: 'Crear extensión',
				icon: 'calendar-plus',
				group: 'edit',
				href: carryVolver(resolve('/(app)/pedidos/[id]/extension', { id }), page.url)
			},
			allows.extend
		),
		{
			label: 'Cotizar de nuevo',
			icon: 'repeat',
			group: 'edit',
			href: `${resolve('/(app)/cotizaciones/nueva')}?pedido=${id}`
		},
		allowedAction(
			{
				label: 'Emitir cuenta de cobro',
				icon: 'receipt',
				group: 'money',
				href: `${resolve('/(app)/cuentas-de-cobro/nueva')}?pedido=${id}`
			},
			allows.receivable
		),
		allowedAction(
			{ label: 'Reportar novedad', icon: 'alert', group: 'notes', href: reportHref },
			allows.incident
		),
		{
			label: 'Agregar nota',
			icon: 'sticky-note',
			group: 'notes',
			onclick: () => (isAddNoteOpen = true)
		},
		allowedAction(
			{
				label: 'Corregir estado',
				icon: 'wrench',
				group: 'danger',
				onclick: () => (isCorrectOpen = true)
			},
			allows.correctStatus
		),
		allowedAction(
			{ label: 'Cancelar pedido', icon: 'ban', group: 'danger', onclick: startCancel },
			allows.cancel
		)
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
		<ScreenHeader title="Pedido #{order.id}" backHref={data.volver}>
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
			volver: resolve('/(app)/pedidos/[id]', { id }),
			reportHref: null === allows.incident ? reportHref : null,
			buttonSize: 'sm',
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
						<a
							href="{resolve('/(app)/cotizaciones/[id]', {
								id: String(data.quoteId)
							})}{volverSearch(page.url)}"
						>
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
		{#snippet nextStep()}
			{#if paymentStep}
				<NextStep secondary={paymentStep} />
			{/if}
		{/snippet}
	</OrderDetail>

	{#if copyNotice}
		<p class="copy-notice" role="status">{copyNotice}</p>
	{/if}
</Screen>

{#if null === allows.correctStatus}
	<CorrectStatusSheet
		bind:open={isCorrectOpen}
		orderId={order.id}
		status={order.status}
		message={form?.correctMessage}
		productsMessage={form?.productsMessage}
		extensions={order.extensions}
		accountantNotice={data.accountantNotice}
	/>
{/if}

{#if null === allows.cancel}
	<Modal
		bind:open={isCancelOpen}
		title="Cancelar pedido #{order.id}"
		body="El pedido queda cancelado y solo de lectura; se pueden seguir registrando pagos. Para reservarlo otra vez, «Cotizar de nuevo»."
	>
		{#if null !== data.accountantNotice}
			<div class="accountant"><Notice tone="warning">{data.accountantNotice}</Notice></div>
		{/if}
		<form
			id="cancel"
			method="POST"
			action="?/cancelar"
			novalidate
			use:enhance={cancel.submit(closeOnSuccess(() => (isCancelOpen = false)))}
		>
			<FormBanner message={cancel.errors.banner} />
			<Field label="Motivo" id="cancel-reason" error={cancel.errors.of('reason')}>
				<Textarea
					id="cancel-reason"
					name="reason"
					placeholder="Ej. El cliente aplazó el evento"
					aria-invalid={undefined !== cancel.errors.of('reason')}
					required
					oninput={() => cancel.errors.clear('reason')}
					bind:value={reason}
				/>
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

<style>
	.accountant {
		margin-bottom: var(--field-gap);
	}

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
</style>
