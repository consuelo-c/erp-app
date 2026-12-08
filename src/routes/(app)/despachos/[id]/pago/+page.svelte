<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { online } from 'svelte/reactivity/window';
	import { summarizeMoney } from '$lib/orders';
	import type { MoneyRowKind } from '$lib/server/services/order-money';
	import PaymentEntry from '../../../PaymentEntry.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const order = $derived(data.order);

	const isRefundOnly = $derived(
		data.entry.concepts.every((concept) => 'DEPOSIT_REFUND' === concept)
	);
	const summaryKinds: readonly MoneyRowKind[] = $derived(
		null !== order.receivableId
			? ['receivable']
			: ['balance', ...(isRefundOnly ? [] : ['depositAgreed' as const]), 'depositReceived']
	);
	const lead = $derived(
		[
			`Pedido #${order.id}`,
			order.client.name,
			...summarizeMoney(order.money.rows, summaryKinds)
		].join(' · ')
	);
</script>

<svelte:head>
	<title>Registrar pago · Pedido #{order.id} · Despachos · Banquetes Consuelo C</title>
</svelte:head>

<PaymentEntry
	{lead}
	notesPlaceholder={isRefundOnly ? 'Ej. Sin daños en la recogida' : 'Ej. Pagó al recibir'}
	closeHref="{resolve('/(app)/despachos/[id]', { id: String(order.id) })}{page.url.search}"
	concepts={data.entry.concepts}
	methods={data.entry.methods}
	methodHintOf={(method) => data.entry.methodHints[method]}
	isOffline={false === online.current}
	clientName={order.client.name}
	clientBankAccount={data.options.clientBankAccount}
	today={data.today}
	{form}
	money={order.money.concepts}
	activeIncidents={data.activeIncidents}
/>
