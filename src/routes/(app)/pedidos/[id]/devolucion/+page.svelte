<script lang="ts">
	import { resolve } from '$app/paths';
	import { online } from 'svelte/reactivity/window';
	import { formatBalance } from '$lib/format';
	import CollectedEntry from '../../../CollectedEntry.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const order = $derived(data.order);
</script>

<svelte:head>
	<title>Registrar devolución · Pedido #{order.id} · Pedidos · Banquetes Consuelo C</title>
</svelte:head>

<CollectedEntry
	title="Registrar devolución"
	lead={`Pedido #${order.id} · ${order.client.name} · Depósito por devolver ${formatBalance(data.amount)}`}
	closeHref={resolve('/(app)/pedidos/[id]', { id: String(order.id) })}
	amount={data.amount}
	notesPlaceholder="Ej. Sin daños en la recogida"
	isOffline={false === online.current}
	{form}
/>
