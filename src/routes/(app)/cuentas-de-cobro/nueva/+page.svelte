<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import SearchInput from '#lib/components/SearchInput.svelte';
	import { formatShortDay } from '#lib/datetime.ts';
	import { formatPesos } from '#lib/format.ts';
	import ReceivableForm from '../ReceivableForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const startingOrderId = $derived(data.receivable?.originOrderId ?? undefined);
	const closeHref = $derived(
		undefined === startingOrderId
			? resolve('/(app)/cuentas-de-cobro')
			: resolve('/(app)/pedidos/[id]', { id: String(startingOrderId) })
	);
	let query = $derived(data.text);
</script>

<svelte:head>
	<title>Emitir cuenta de cobro · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Emitir cuenta de cobro">
			<IconButton icon="close" label="Cerrar" href={closeHref} />
		</ScreenHeader>
	{/snippet}

	{#if data.receivable}
		<p class="meta lead">
			Desde el pedido #{startingOrderId} ·
			<a href={resolve('/(app)/cuentas-de-cobro/nueva')}>Elegir otro pedido</a>
		</p>
		<ReceivableForm
			receivable={data.receivable}
			hint="Los pedidos del cliente que no están cancelados ni en otra cuenta de cobro. Debe quedar al menos uno marcado."
			submitLabel="Emitir cuenta de cobro"
			cancelHref={closeHref}
			failure={form}
		/>
	{:else if data.picker}
		<div class="picker">
			<p class="ask">¿De qué pedido es la cuenta de cobro?</p>
			<p class="meta lead">
				Pedidos sin cancelar y sin otra cuenta de cobro. Después puedes sumar otros pedidos del
				mismo cliente.
			</p>
			<form class="search" method="GET">
				<SearchInput name="texto" placeholder="Número de pedido o cliente" bind:value={query} />
				<Button type="submit" variant="secondary">Buscar</Button>
			</form>
			{#if 0 === data.picker.orders.length}
				<p class="meta none">Ningún pedido coincide.</p>
			{:else}
				<ul class="rows">
					{#each data.picker.orders as order (order.id)}
						<li class="row">
							<a
								class="row__link"
								href="{resolve('/(app)/cuentas-de-cobro/nueva')}?{new URLSearchParams({
									pedido: String(order.id)
								})}"
							>
								<span class="row__main">
									<b>Pedido #{order.id} · {order.clientName}</b>
									<span class="meta">
										Evento {formatShortDay(order.eventDate)} · Total {formatPesos(order.orderTotal)}
									</span>
								</span>
								<span class="row__amount">
									{#if 0 >= order.balance}
										<Badge tone="success">Pagado</Badge>
									{:else}
										Saldo <b>{formatPesos(order.balance)}</b>
									{/if}
								</span>
							</a>
						</li>
					{/each}
				</ul>
				{#if data.picker.hasMore}
					<p class="meta more">Se muestran los 50 pedidos más recientes. Busca para ver otros.</p>
				{/if}
			{/if}
		</div>
	{/if}
</Screen>

<style>
	p {
		margin: 0;
	}

	.lead {
		margin: 0 0 var(--space-8);
	}

	.picker {
		max-width: 720px;
	}

	.ask {
		margin-bottom: var(--space-3);
		font-weight: var(--weight-bold);
	}

	.search {
		display: flex;
		gap: var(--space-4);
		align-items: flex-start;
	}

	.search :global(.search-input) {
		flex: 1;
	}

	.none {
		padding: var(--space-12) 0;
		text-align: center;
	}

	.more {
		padding: var(--space-4) 0;
	}

	.rows {
		padding: 0;
		margin: var(--space-4) 0 0;
		list-style: none;
	}

	.row {
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.row__link {
		display: flex;
		gap: var(--space-4);
		align-items: center;
		justify-content: space-between;
		min-width: 0;
		min-height: 44px;
		padding: var(--space-4) 0;
		font-variant-numeric: tabular-nums;
		color: inherit;
		text-decoration: none;
	}

	.row__main {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}

	.row__amount {
		white-space: nowrap;
	}
</style>
