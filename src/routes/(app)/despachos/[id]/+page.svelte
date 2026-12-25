<script lang="ts">
	import Textarea from '#lib/components/Textarea.svelte';
	import type { SubmitFunction } from '$app/forms';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { getSafeVolver, ONE_TIME_PARAMS, withVolver } from '#lib/navigation.ts';
	import { online } from 'svelte/reactivity/window';
	import ActionMenu, { type MenuAction } from '#lib/components/ActionMenu.svelte';
	import Badge, { ORDER_STATUS_TONES } from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import NextStep from '#lib/components/NextStep.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { formatInstantTime } from '#lib/datetime.ts';
	import { createMessageErrors } from '#lib/form-errors.svelte.ts';
	import { allowedAction, OFFLINE_REASON } from '#lib/allows.ts';
	import { ORDER_STATUS_LABELS } from '#lib/labels.ts';
	import { lineMark, loadChecklist, saveChecklist } from '#lib/offline.ts';
	import { nextOperationalStatus } from '#lib/orders.ts';
	import { holdsAnyRole, POLICIES } from '#lib/roles.ts';
	import type { OrderDetail as OrderDetailData } from '#lib/server/services/orders.ts';
	import OrderDetail from '../../OrderDetail.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const order = $derived(data.order);
	const delivery = $derived(order.delivery);
	const pickup = $derived(order.pickup);
	const id = $derived(String(order.id));

	const nextStatus = $derived(
		nextOperationalStatus({
			from: order.status,
			deliveryMethod: delivery.method,
			returnMethod: pickup.method
		})
	);
	const isOffline = $derived(null !== data.capturedAt || !online.current);

	const allows = $derived(data.allows);

	const ORDERS_REFUSED = 'Solo el Administrador, el Gerente o un Vendedor ven Pedidos.';

	function offlineAwareAction(action: MenuAction, refusal: string | null): MenuAction | false {
		const allowed = allowedAction(action, refusal);
		return allowed && isOffline ? { ...allowed, disabled: true, reason: OFFLINE_REASON } : allowed;
	}

	const reportHref = $derived(
		`${resolve('/(app)/novedades/nueva')}?${new URLSearchParams({
			pedido: id,
			volver: keepOrigin(resolve('/(app)/despachos/[id]', { id }))
		})}`
	);

	const advanceStep = $derived(
		nextStatus
			? offlineAwareAction(
					{
						label: `Marcar como ${ORDER_STATUS_LABELS[nextStatus]}`,
						icon: 'check',
						group: 'edit',
						onclick: startAdvance
					},
					allows?.status ?? null
				)
			: false
	);
	const paymentStep = $derived(
		offlineAwareAction(
			{ label: 'Cobrar o devolver', icon: 'wallet', group: 'money', href: paymentHref() },
			allows?.payment ?? null
		)
	);
	const stepContext = $derived(
		nextStatus
			? `Ahora: ${ORDER_STATUS_LABELS[order.status]} · Sigue: ${ORDER_STATUS_LABELS[nextStatus]}`
			: `Ahora: ${ORDER_STATUS_LABELS[order.status]}`
	);

	const menuActions: (MenuAction | false)[] = $derived([
		offlineAwareAction(
			{
				label: 'Historial',
				icon: 'file',
				group: 'view',
				href: keepOrigin(resolve('/(app)/despachos/[id]/historial', { id }))
			},
			null
		),
		offlineAwareAction(
			{
				label: 'Programar despacho/recogida',
				icon: 'clock',
				group: 'edit',
				href: keepOrigin(resolve('/(app)/despachos/[id]/fechas', { id }))
			},
			allows?.reschedule ?? null
		),
		offlineAwareAction(
			{
				label: 'Reportar novedad',
				icon: 'alert',
				group: 'notes',
				href: reportHref
			},
			allows ? allows.incident : null
		),
		offlineAwareAction(
			{
				label: 'Agregar nota',
				icon: 'sticky-note',
				group: 'notes',
				onclick: () => (isAddNoteOpen = true)
			},
			null
		),
		offlineAwareAction(
			{
				label: 'Ver en Pedidos',
				icon: 'clipboard',
				group: 'view',
				href: withVolver(resolve('/(app)/pedidos/[id]', { id }), page.url)
			},
			holdsAnyRole(data.roles, POLICIES.orders) ? null : ORDERS_REFUSED
		)
	]);

	type Item = OrderDetailData['items'][number];
	const hasChecklist = $derived(null !== nextStatus);
	let ticked = $derived(loadChecklist(id, order.status));

	function isTicked(item: Item): boolean {
		return ticked.includes(lineMark(item));
	}

	function toggleLine(toggled: Item) {
		ticked = order.items
			.filter((item) => (item === toggled ? !isTicked(item) : isTicked(item)))
			.map(lineMark);
		saveChecklist(id, order.status, ticked);
	}

	const advance = createMessageErrors(null, 'advanceMessage', () => form?.advanceMessage);

	let isAdvanceOpen = $state(false);
	let isAddNoteOpen = $state(false);
	let note = $state('');

	function startAdvance() {
		note = '';
		advance.reset();
		isAdvanceOpen = true;
	}

	const closeOnSuccess: SubmitFunction = () => {
		return async ({ result, update }) => {
			if ('success' === result.type) {
				isAdvanceOpen = false;
			}
			await update({ reset: false });
		};
	};

	const originSearch = $derived.by(() => {
		const kept = [...page.url.searchParams].filter(
			([name]) => ![...ONE_TIME_PARAMS, 'volver'].includes(name)
		);
		return 0 === kept.length ? '' : `?${new URLSearchParams(kept)}`;
	});
	const backHref = $derived(
		getSafeVolver(
			page.url.searchParams.get('volver'),
			`${resolve('/(app)/despachos')}${originSearch}`
		)
	);

	function paymentHref(): string {
		const volver = keepOrigin(resolve('/(app)/despachos/[id]', { id }));
		return `${resolve('/(app)/pagos')}?${new URLSearchParams({ pedido: id, volver })}`;
	}

	function keepOrigin(href: string): string {
		return `${href}${originSearch}`;
	}

	function orderHref(orderId: number): string {
		return keepOrigin(resolve('/(app)/despachos/[id]', { id: String(orderId) }));
	}
</script>

<svelte:head>
	<title>Pedido #{order.id} · Despachos · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Despacho pedido #{order.id}" {backHref}>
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
		{orderHref}
		canOpenReceivables={holdsAnyRole(data.roles, POLICIES.receivables)}
		envelope={data.envelope}
		incidents={isOffline ? null : data.incidents}
		incidentCards={{
			volver: keepOrigin(resolve('/(app)/despachos/[id]', { id })),
			reportHref: allows && null === allows.incident ? reportHref : null
		}}
		productSubline="unit"
		isProductsLast
		checklist={hasChecklist ? { isTicked, toggle: toggleLine } : undefined}
		bind:isAddNoteOpen
		addNoteMessage={form?.addNoteMessage}
		changeNoteMessage={form?.changeNoteMessage}
		{isOffline}
	>
		{#snippet leadNotices()}
			{#if data.warning}
				<div class="lead-notice">
					<Notice tone="warning">Se guardó. {data.warning}</Notice>
				</div>
			{/if}
			{#if isOffline}
				<div class="lead-notice">
					<Notice tone="warning">
						<strong class="offline__title">
							Sin señal{null === data.capturedAt
								? ''
								: ` · Datos de las ${formatInstantTime(data.capturedAt)}`}
						</strong>
						Las acciones necesitan señal.
					</Notice>
				</div>
			{/if}
		{/snippet}
		{#snippet nextStep()}
			<NextStep context={stepContext} secondary={paymentStep} primary={advanceStep} />
		{/snippet}
	</OrderDetail>
</Screen>

{#if nextStatus}
	<Modal
		bind:open={isAdvanceOpen}
		title="¿Marcar el pedido #{order.id} como {ORDER_STATUS_LABELS[nextStatus]}?"
		body="No se puede deshacer."
	>
		<form
			id="advance"
			method="POST"
			action="?/avanzar"
			novalidate
			use:enhance={advance.submit(closeOnSuccess)}
		>
			<FormBanner message={advance.errors.banner} />
			<input type="hidden" name="status" value={nextStatus} />
			<Field label="Nota (opcional)" id="advance-note">
				<Textarea
					id="advance-note"
					name="notes"
					placeholder={'PICKED' === nextStatus
						? 'Ej. Está ya en el camión. Está marcado como Sandra'
						: 'Ej. Recibió el celador. Cobré $20.000'}
					bind:value={note}
				/>
			</Field>
		</form>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (isAdvanceOpen = false)}>
				Cancelar
			</Button>
			<Button type="submit" form="advance" size="md">Confirmar</Button>
		{/snippet}
	</Modal>
{/if}

<style>
	.badges {
		display: flex;
		flex: none;
		gap: var(--space-3);
	}

	.offline__title {
		display: block;
		margin-bottom: var(--space-1);
		font-size: var(--text-base);
	}
</style>
