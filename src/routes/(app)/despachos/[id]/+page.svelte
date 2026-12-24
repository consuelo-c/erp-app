<script lang="ts">
	import Textarea from '#lib/components/Textarea.svelte';
	import type { SubmitFunction } from '$app/forms';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { online } from 'svelte/reactivity/window';
	import ActionMenu, { type MenuAction } from '#lib/components/ActionMenu.svelte';
	import PrototypeActionMenu, {
		type PrototypeActionGroup
	} from '#lib/components/PrototypeActionMenu.svelte';
	import PrototypeNextSteps, { type NextStep } from '#lib/components/PrototypeNextSteps.svelte';
	import { proto } from '#lib/prototype-state.svelte.ts';
	import Badge, { ORDER_STATUS_TONES } from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Modal from '#lib/components/Modal.svelte';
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

	function item(action: MenuAction, refusal: string | null): MenuAction | false {
		const allowed = allowedAction(action, refusal);
		return allowed && isOffline ? { ...allowed, disabled: true, reason: OFFLINE_REASON } : allowed;
	}

	const reportHref = $derived(
		`${resolve('/(app)/novedades/nueva')}?${new URLSearchParams({
			pedido: id,
			volver: keepOrigin(resolve('/(app)/despachos/[id]', { id }))
		})}`
	);

	const menuActions: (MenuAction | false)[] = $derived([
		item(
			{
				label: 'Historial',
				icon: 'file',
				href: keepOrigin(resolve('/(app)/despachos/[id]/historial', { id }))
			},
			null
		),
		item(
			{
				label: nextStatus ? `Marcar como ${ORDER_STATUS_LABELS[nextStatus]}` : 'Cambiar estado',
				icon: 'check',
				onclick: startAdvance
			},
			allows?.status ?? null
		),
		item(
			{
				label: 'Programar despacho/recogida',
				icon: 'clock',
				href: keepOrigin(resolve('/(app)/despachos/[id]/fechas', { id }))
			},
			allows?.reschedule ?? null
		),
		item(
			{ label: 'Cobrar o devolver', icon: 'wallet', href: paymentHref() },
			allows?.payment ?? null
		),
		item(
			{
				label: 'Reportar novedad',
				icon: 'alert',
				href: reportHref
			},
			allows ? allows.incident : null
		),
		item(
			{ label: 'Agregar nota', icon: 'sticky-note', onclick: () => (isAddNoteOpen = true) },
			null
		),
		item(
			{ label: 'Ver en Pedidos', icon: 'clipboard', href: resolve('/(app)/pedidos/[id]', { id }) },
			holdsAnyRole(data.roles, POLICIES.orders) ? null : ORDERS_REFUSED
		)
	]);

	const nextSteps: NextStep[] = $derived(
		([] as (NextStep | false | null)[])
			.concat(
				null !== nextStatus && null === (allows?.status ?? null)
					? {
							label: `Marcar como ${ORDER_STATUS_LABELS[nextStatus]}`,
							icon: 'check' as const,
							onclick: startAdvance
						}
					: false,
				null === (allows?.payment ?? null)
					? { label: 'Cobrar', icon: 'wallet' as const, href: paymentHref() }
					: false
			)
			.filter((step): step is NextStep => Boolean(step))
	);

	const nextContext = $derived(
		nextStatus
			? `Ahora: ${ORDER_STATUS_LABELS[order.status]} · Sigue: ${ORDER_STATUS_LABELS[nextStatus]}`
			: `Estado: ${ORDER_STATUS_LABELS[order.status]}`
	);

	const menuGroups: PrototypeActionGroup[] = $derived([
		{
			label: 'Ver',
			actions: [
				item(
					{
						label: 'Historial',
						icon: 'file',
						href: keepOrigin(resolve('/(app)/despachos/[id]/historial', { id }))
					},
					null
				),
				item(
					{
						label: 'Ver en Pedidos',
						icon: 'clipboard',
						href: resolve('/(app)/pedidos/[id]', { id })
					},
					holdsAnyRole(data.roles, POLICIES.orders) ? null : ORDERS_REFUSED
				)
			]
		},
		{
			label: 'Editar',
			actions: [
				item(
					{
						label: 'Programar despacho/recogida',
						icon: 'calendar-plus',
						href: keepOrigin(resolve('/(app)/despachos/[id]/fechas', { id }))
					},
					allows?.reschedule ?? null
				)
			]
		},
		{
			label: 'Notas',
			actions: [
				item(
					{ label: 'Agregar nota', icon: 'sticky-note', onclick: () => (isAddNoteOpen = true) },
					null
				),
				item(
					{ label: 'Reportar novedad', icon: 'alert', href: reportHref },
					allows ? allows.incident : null
				)
			]
		},
		{
			label: 'Peligro',
			isDanger: true,
			actions: [
				item({ label: 'Corregir estado (prototipo)', icon: 'repeat', onclick: () => {} }, null),
				item({ label: 'Cancelar pedido (prototipo)', icon: 'ban', onclick: () => {} }, null)
			]
		}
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
		const kept = [...page.url.searchParams].filter(([name]) => 'pago' !== name);
		return 0 === kept.length ? '' : `?${new URLSearchParams(kept)}`;
	});
	const backHref = $derived(`${resolve('/(app)/despachos')}${originSearch}`);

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
				{#if '0' === proto.variant}
					<ActionMenu actions={menuActions} />
				{:else}
					<PrototypeNextSteps steps={nextSteps} variant={proto.variant} place="inline" />
					<PrototypeActionMenu groups={menuGroups} variant={proto.variant} />
				{/if}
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
						Las acciones del menú «…» necesitan señal.
					</Notice>
				</div>
			{/if}
		{/snippet}
	</OrderDetail>
</Screen>

<PrototypeNextSteps
	steps={'0' === proto.variant ? [] : nextSteps}
	variant={proto.variant}
	place="pinned"
	context={nextContext}
/>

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
