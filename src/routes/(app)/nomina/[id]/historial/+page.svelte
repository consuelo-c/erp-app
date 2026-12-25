<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Timeline from '#lib/components/Timeline.svelte';
	import { formatInstant } from '#lib/datetime.ts';
	import { volverSearch } from '#lib/navigation.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const TITLES: Record<string, string> = {
		CREATED: 'Borrador creado',
		EDITED: 'Editada',
		PAID: 'Pagada',
		PAYMENT_ANNULLED: 'Pago anulado'
	};

	const movementHref = (id: number) => resolve('/(app)/caja/[id]', { id: String(id) });
</script>

<svelte:head>
	<title>Historial · Liquidación #{data.runId} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader
			title="Historial liquidación #{data.runId}"
			backHref={resolve('/(app)/nomina/[id]', { id: String(data.runId) })}
		/>
	{/snippet}

	<Timeline>
		{#each data.entries as entry (entry.id)}
			<li>
				<div class="timeline__title">{TITLES[entry.action] ?? entry.action}</div>
				<div class="timeline__meta">{formatInstant(entry.createdAt)} · {entry.actorUsername}</div>
				{#if entry.reason}
					<p class="timeline__reason">Motivo: {entry.reason}</p>
				{/if}
				{#if null !== entry.paymentId && null !== entry.reversalId}
					<p class="timeline__meta">
						<a href="{movementHref(entry.paymentId)}{volverSearch(page.url)}">Pago</a> ·
						<a href="{movementHref(entry.reversalId)}{volverSearch(page.url)}">
							Movimiento contrario
						</a>
					</p>
				{/if}
			</li>
		{/each}
	</Timeline>
</Screen>

<style>
	.timeline__reason {
		margin: var(--space-4) 0 0;
	}
</style>
