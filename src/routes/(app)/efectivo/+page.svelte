<script lang="ts">
	import { resolve } from '$app/paths';
	import Screen from '#lib/components/Screen.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { formatShortDay } from '#lib/datetime.ts';
	import { formatBalance, formatPesos } from '#lib/format.ts';
	import { page } from '$app/state';
	import Notice from '#lib/components/Notice.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const { people, depositsToReturn, allows } = $derived(data.holding);
	const total = $derived(people.reduce((sum, { balance }) => sum + balance, 0));

	function personHref(employeeId: number): string {
		return null === allows.count
			? `${resolve('/(app)/efectivo/recibir')}?de=${employeeId}`
			: resolve('/(app)/efectivo/mi-efectivo');
	}

	const savedNotice = $derived(
		{ entrega: 'Entrega guardada con éxito', cuadre: 'Cuadre guardado con éxito' }[
			page.url.searchParams.get('guardado') ?? ''
		]
	);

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
					<ListAction label="Registrar entrega" href={resolve('/(app)/efectivo/recibir')} />
				{/if}
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if undefined !== savedNotice}
		<Notice tone="success">{savedNotice}</Notice>
	{/if}

	{#if 0 === people.length}
		<p class="meta none">Nadie tiene efectivo por entregar.</p>
	{/if}

	{#if 0 < people.length}
		<ul class="phone-rows">
			{#each people as person (person.employeeId)}
				<li>
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built with resolve() -->
					<a class="phone-row" href={personHref(person.employeeId)}>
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
							href="{resolve('/(app)/efectivo/cuadre')}?persona={person.employeeId}"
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
</Screen>

<style>
	p {
		margin: 0;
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
