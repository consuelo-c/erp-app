<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatBalance } from '$lib/format';
	import type { MoneyRowKind } from '$lib/server/services/order-money';
	import PaymentEntry from '../../../PaymentEntry.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const order = $derived(data.order);
	const carriers = $derived(data.options.carriers);

	// The cuenta de cobro that bills the order, else what it owes or, cancelled, is owed.
	const summaryKinds: readonly MoneyRowKind[] = $derived(
		null === order.receivableId ? ['balance', 'owedToClient'] : ['receivable']
	);
	const lead = $derived(
		[
			`Pedido #${order.id}`,
			...order.money.rows
				.filter((row) => summaryKinds.includes(row.kind))
				.map((row) =>
					null === row.amount ? row.label : `${row.label} ${formatBalance(row.amount)}`
				)
		].join(' · ')
	);
</script>

<svelte:head>
	<title>Registrar pago · Pedido #{order.id} · Banquetes Consuelo C</title>
</svelte:head>

<PaymentEntry
	{lead}
	conceptNote={order.money.concepts.INSTALLMENT.refusal ?? undefined}
	closeHref={resolve('/(app)/pedidos/[id]', { id: String(order.id) })}
	concepts={data.concepts}
	clientName={order.client.name}
	clientBankAccount={data.options.clientBankAccount}
	{carriers}
	today={data.today}
	{form}
	money={order.money.concepts}
	activeIncidents={data.activeIncidents}
/>
