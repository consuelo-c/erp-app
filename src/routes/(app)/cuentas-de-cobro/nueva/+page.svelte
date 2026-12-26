<!-- PROTOTYPE, throwaway (#1268). Pedido picker + form, switch with ?variant=A|B. Never merge. -->
<script lang="ts">
	/* eslint-disable -- throwaway prototype (#1268) */
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Badge from '#lib/components/Badge.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import SearchInput from '#lib/components/SearchInput.svelte';
	import { formatShortDay } from '#lib/datetime.ts';
	import { formatPesos, matchesEveryWord } from '#lib/format.ts';
	import ReceivableForm from '../ReceivableForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const VARIANTS = [
		{ key: 'A', name: 'Flat searchable picker · one-column form' },
		{ key: 'B', name: 'Picker grouped by client · form with summary column' }
	];
	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');

	const startingOrderId = $derived(data.receivable?.checkedOrderIds[0]);
	const closeHref = $derived(
		undefined === startingOrderId
			? resolve('/(app)/cuentas-de-cobro')
			: resolve('/(app)/pedidos/[id]', { id: String(startingOrderId) })
	);

	let query = $state('');
	const shown = $derived(
		data.figures.filter((order) => matchesEveryWord(`${order.id} #${order.id} ${order.clientName}`, query))
	);
	const byClient = $derived(
		Object.entries(Object.groupBy(shown, (order) => order.clientName)).sort(([left], [right]) =>
			left.localeCompare(right, 'es')
		)
	);

	function pickHref(orderId: number): string {
		return `?${new URLSearchParams({ pedido: String(orderId), variant })}`;
	}
</script>

<svelte:head>
	<title>Nueva cuenta de cobro · Banquetes Consuelo C</title>
</svelte:head>

{#snippet pickRow(order: (typeof data.figures)[number], showClient: boolean)}
	<li>
		<a class="pick" href={pickHref(order.id)}>
			<span class="pick__main">
				<b>
					Pedido #{order.id}
					{#if showClient}· {order.clientName}{/if}
				</b>
				<span class="meta">Evento {formatShortDay(order.eventDate)} · Total {formatPesos(order.orderTotal)}</span>
			</span>
			<span class="pick__amount">
				{#if 0 >= order.balance}
					<Badge tone="success">Pagado</Badge>
				{:else}
					<span class="meta">Saldo</span><b>{formatPesos(order.balance)}</b>
				{/if}
			</span>
		</a>
	</li>
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Nueva cuenta de cobro">
			<IconButton icon="close" label="Cerrar" href={closeHref} />
		</ScreenHeader>
	{/snippet}

	{#if data.receivable}
		<p class="meta lead">
			Desde el pedido #{startingOrderId} · <a href="?variant={variant}">Elegir otro pedido</a>
		</p>
		<ReceivableForm
			receivable={data.receivable}
			hint="Los pedidos del cliente que no están cancelados ni en otra cuenta de cobro."
			submitLabel="Emitir cuenta de cobro"
			cancelHref={closeHref}
			failure={form}
			figures={data.figures}
			freezeDay={data.freezeDay}
			originId={startingOrderId}
			layout={'B' === variant ? 'summary' : 'single'}
		/>
	{:else}
		<div class="picker">
			<p class="lead">¿De qué pedido es la cuenta de cobro?</p>
			<p class="meta lead">
				Pedidos sin cancelar y sin otra cuenta de cobro. Después puedes sumar otros pedidos del mismo
				cliente.
			</p>
			<SearchInput placeholder="Número de pedido o cliente" bind:value={query} />
			{#if 0 === shown.length}
				<p class="meta none">Ningún pedido coincide.</p>
			{:else if 'A' === variant}
				<ul class="picks">
					{#each shown as order (order.id)}
						{@render pickRow(order, true)}
					{/each}
				</ul>
			{:else}
				{#each byClient as [clientName, orders] (clientName)}
					<h2 class="group">{clientName}</h2>
					<ul class="picks">
						{#each orders ?? [] as order (order.id)}
							{@render pickRow(order, false)}
						{/each}
					</ul>
				{/each}
			{/if}
		</div>
	{/if}
</Screen>

<PrototypeSwitcher variants={VARIANTS} />

<style>
	/* stylelint-disable */
	.lead {
		margin: 0 0 var(--space-6);
	}

	.picker {
		max-width: 720px;
	}

	.none {
		padding: var(--space-12) 0;
		text-align: center;
	}

	.group {
		margin: var(--space-9) 0 var(--space-2);
		font-size: var(--text-md);
	}

	.picks {
		padding: 0;
		margin: var(--space-4) 0 0;
		list-style: none;
	}

	.pick {
		display: flex;
		gap: var(--space-5);
		align-items: center;
		justify-content: space-between;
		min-height: 44px;
		padding: var(--space-4) 0;
		font-variant-numeric: tabular-nums;
		color: inherit;
		text-decoration: none;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.pick:hover {
		background: var(--surface-subtle);
	}

	.pick__main {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}

	.pick__amount {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		white-space: nowrap;
	}
</style>
