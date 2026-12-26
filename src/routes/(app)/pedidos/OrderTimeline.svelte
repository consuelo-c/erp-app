<script lang="ts">
	import { resolve } from '$app/paths';
	import { ORDER_STATUS_LABELS } from '#lib/labels.ts';
	import type { TimelineEntry } from '#lib/server/services/orders.ts';
	import EventTimeline from '../EventTimeline.svelte';

	let {
		orderId: id,
		entries,
		backHref
	}: { orderId: number; entries: TimelineEntry[]; backHref: string } = $props();

	const orderId = $derived(String(id));

	const ACTION_TITLES: Record<TimelineEntry['action'], string> = {
		CREATED: 'Creado',
		EDITED: 'Editado',
		RESCHEDULED: 'Fechas cambiadas',
		STATUS_CHANGED: 'Cambio de estado',
		STATUS_CORRECTED: 'Estado corregido',
		CANCELLED: 'Cancelado',
		RECEIVABLE_LINKED: 'Incluido en la cuenta de cobro',
		RECEIVABLE_UNLINKED: 'Retirado de la cuenta de cobro',
		DEPOSIT_RECEIVED: 'Depósito recibido por'
	};

	function correctedTitle({ status, fromStatus }: TimelineEntry): string {
		const [from, to] = [fromStatus, status].map((each) => (each ? ORDER_STATUS_LABELS[each] : '?'));
		return `${ACTION_TITLES.STATUS_CORRECTED}: de ${from} a ${to}`;
	}

	function titleOf(entry: TimelineEntry): string {
		if ('STATUS_CHANGED' === entry.action && null !== entry.status) {
			return ORDER_STATUS_LABELS[entry.status];
		}
		if ('STATUS_CORRECTED' === entry.action) {
			return correctedTitle(entry);
		}
		if ('DEPOSIT_RECEIVED' === entry.action) {
			return `${ACTION_TITLES[entry.action]} ${entry.depositReceiver ?? 'la caja'}`;
		}
		if (null !== entry.receivableId) {
			return `${ACTION_TITLES[entry.action]} Nº ${entry.receivableId}`;
		}
		return ACTION_TITLES[entry.action];
	}

	function changesHref(eventId: number): string {
		return resolve('/(app)/pedidos/[id]/historial/[evento]', {
			id: orderId,
			evento: String(eventId)
		});
	}
</script>

{#snippet heading(entry: TimelineEntry)}{titleOf(entry)}{/snippet}

<EventTimeline
	title="Historial #{orderId}"
	pageTitle="Historial · Pedido #{orderId}"
	{backHref}
	{entries}
	empty="Aquí aparecerán los cambios de estado, pagos, novedades y notas de este pedido."
	{heading}
	{changesHref}
/>
