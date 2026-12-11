<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { online } from 'svelte/reactivity/window';
	import { formatBalance } from '$lib/format';
	import CollectedEntry from '../../../CollectedEntry.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const order = $derived(data.order);
</script>

<svelte:head>
	<title>Registrar devolución · Pedido #{order.id} · Despachos · Banquetes Consuelo C</title>
</svelte:head>

<CollectedEntry
	title="Registrar devolución"
	lead={`Pedido #${order.id} · ${order.client.name} · Depósito por devolver ${formatBalance(data.amount)}`}
	closeHref={`${resolve('/(app)/despachos/[id]', { id: String(order.id) })}${page.url.search}`}
	amount={data.amount}
	notesPlaceholder="Ej. Sin daños en la recogida"
	isOffline={false === online.current}
	{form}
/>
