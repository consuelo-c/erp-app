<script lang="ts">
	import { resolve } from '$app/paths';
	import { online } from 'svelte/reactivity/window';
	import { formatBalance } from '$lib/format';
	import CollectedEntry from '../../../CollectedEntry.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const order = $derived(data.order);
	const owed = $derived(data.owed);
</script>

<svelte:head>
	<title>Registrar lo cobrado · Pedido #{order.id} · Pedidos · Banquetes Consuelo C</title>
</svelte:head>

<CollectedEntry
	title="Registrar lo cobrado"
	lead={`Pedido #${order.id} · ${order.client.name} · Saldo ${formatBalance(owed.installment)} · Depósito pendiente ${formatBalance(owed.deposit)}`}
	closeHref={resolve('/(app)/pedidos/[id]', { id: String(order.id) })}
	amount={data.amount}
	owed={data.owed}
	notesPlaceholder="Ej. Pagó al recibir"
	isOffline={false === online.current}
	{form}
/>
