<script lang="ts">
	import Textarea from '$lib/components/Textarea.svelte';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { online } from 'svelte/reactivity/window';
	import ActionMenu, { type MenuAction } from '$lib/components/ActionMenu.svelte';
	import Badge, { ORDER_STATUS_TONES } from '$lib/components/Badge.svelte';
	import Button from '$lib/components/Button.svelte';
	import Field from '$lib/components/Field.svelte';
	import FormBanner from '$lib/components/FormBanner.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import { formatInstantTime } from '$lib/datetime';
	import { createMessageErrors } from '$lib/form-errors.svelte';
	import { allowedAction, OFFLINE_REASON } from '$lib/allows';
	import { ORDER_STATUS_LABELS } from '$lib/labels';
	import { lineMark, loadChecklist, saveChecklist } from '$lib/offline';
	import { nextOperationalStatus } from '$lib/orders';
	import { holdsAnyRole, POLICIES } from '$lib/roles';
	import type { OrderDetail as OrderDetailData } from '$lib/server/services/orders';
	import CorrectStatusSheet from '../../CorrectStatusSheet.svelte';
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
				label: 'Imprimir',
				icon: 'printer',
				href: keepOrigin(resolve('/(app)/despachos/[id]/impresion', { id }))
			},
			null
		),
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
				label: 'Cambiar fechas y horas',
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
			{ label: 'Corregir estado', icon: 'edit', onclick: () => (isCorrectOpen = true) },
			order.allows.correctStatus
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
	let isCorrectOpen = $state(false);
	let note = $state('');

	function startAdvance() {
		note = '';
		advance.reopen();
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
	const backHref = $derived(`${resolve('/despachos')}${originSearch}`);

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
		<ScreenHeader title="Pedido #{order.id}" {backHref}>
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
		checklist={hasChecklist ? { isTicked, toggle: toggleLine } : undefined}
		bind:isAddNoteOpen
		addNoteMessage={form?.addNoteMessage}
		changeNoteMessage={form?.changeNoteMessage}
		{isOffline}
	>
		{#snippet leadNotices()}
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

{#if null === order.allows.correctStatus}
	<CorrectStatusSheet
		bind:open={isCorrectOpen}
		orderId={order.id}
		status={order.status}
		message={form?.correctMessage}
		productsMessage={form?.productsMessage}
		extensions={order.extensions}
	/>
{/if}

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
