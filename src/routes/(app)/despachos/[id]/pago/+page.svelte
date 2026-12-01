<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { online } from 'svelte/reactivity/window';
	import { formatBalance } from '$lib/format';
	import type { MoneyRowKind } from '$lib/server/services/order-money';
	import PaymentEntry from '../../../PaymentEntry.svelte';
	import type { PageProps } from './$types';

	// The office's «Registrar pago», cut down to what Despachos records on the road: the concepts,
	// methods, locks and notes the service gives this login now, and only with signal.
	let { data, form }: PageProps = $props();

	const order = $derived(data.order);

	// At pickup the deposit held is what's given back; on the way, what's still owed of it too.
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
			...order.money.rows
				.filter((row) => summaryKinds.includes(row.kind))
				.map((row) =>
					null === row.amount ? row.label : `${row.label} ${formatBalance(row.amount)}`
				)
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
	amountLockNoteOf={(concept) => data.entry.amountLocks[concept]}
/>
