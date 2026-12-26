<script lang="ts">
	import { resolve } from '$app/paths';
	import Screen from '#lib/components/Screen.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { formatShortDay } from '#lib/datetime.ts';
	import { formatBalance, formatPesos } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const { people, depositsToReturn, allows } = $derived(data.holding);
	const total = $derived(people.reduce((sum, { balance }) => sum + balance, 0));

	function lastHandoverText(date: string | null): string {
		return null === date ? 'Nunca' : formatShortDay(date);
	}
</script>

<svelte:head>
	<title>Efectivo por entregar · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Efectivo por entregar">
			{#snippet actions()}
				{#if null === allows.record}
					<ListAction label="Registrar entrega" href={resolve('/(app)/efectivo/entrega')} />
				{/if}
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if 0 === people.length}
		<p class="meta none">Nadie tiene efectivo por entregar.</p>
	{/if}

	<div class="page">
		{#if 0 < people.length}
			<ul class="phone-rows">
				{#each people as person (person.employeeId)}
					<li>
						<a
							class="phone-row"
							href={resolve('/(app)/efectivo/[persona]', { persona: String(person.employeeId) })}
						>
							<span class="phone-row__main">
								<b>{person.name}</b>
								<span class="meta">
									Última entrega: {lastHandoverText(person.lastHandoverDate)}
								</span>
							</span>
							<span class="phone-row__amount">Tiene <b>{formatBalance(person.balance)}</b></span>
						</a>
						{#if null === allows.count}
							<a
								class="row__count"
								href={resolve('/(app)/efectivo/[persona]/cuadre', {
									persona: String(person.employeeId)
								})}
							>
								Cuadrar
							</a>
						{/if}
					</li>
				{/each}
			</ul>
			{#if 1 < people.length}
				<p class="total">
					<span>Total por entregar</span>
					<b class="nowrap">{formatPesos(total)}</b>
				</p>
			{/if}
		{/if}
		<p class="deposits">
			<span>Depósitos por devolver (de todos los clientes)</span>
			<b class="nowrap">{formatPesos(depositsToReturn)}</b>
		</p>
	</div>
</Screen>

<style>
	p {
		margin: 0;
	}

	.page {
		max-width: 720px;
	}

	.none {
		padding: var(--space-14) 0 var(--space-12);
		text-align: center;
	}

	.row__count {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 var(--space-3);
		font-weight: var(--weight-semibold);
		color: var(--text-body);
	}

	.total,
	.deposits {
		display: flex;
		gap: var(--space-5);
		justify-content: space-between;
		padding: var(--space-4) 0;
		font-variant-numeric: tabular-nums;
	}

	.total {
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	.deposits {
		color: var(--text-secondary);
	}

	.nowrap {
		white-space: nowrap;
	}
</style>
