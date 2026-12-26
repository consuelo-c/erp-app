<!-- PROTOTYPE, throwaway (#1268). Two layouts of the Efectivo overview, switch with ?variant=A|B. Never merge. -->
<script lang="ts">
	/* eslint-disable -- throwaway prototype (#1268) */
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ListAction from '#lib/components/ListAction.svelte';
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { formatShortDay } from '#lib/datetime.ts';
	import { formatBalance, formatPesos } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const VARIANTS = [
		{ key: 'A', name: 'Row link + Cuadrar button at its end' },
		{ key: 'B', name: 'Card per person, actions along its foot' }
	];
	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');

	const { people, depositsToReturn, allows } = $derived(data.holding);
	const total = $derived(people.reduce((sum, person) => sum + person.balance, 0));

	function lastHandoverText(date: string | null): string {
		return null === date ? 'Nunca' : formatShortDay(date);
	}

	function personHref(employeeId: number): string {
		return resolve('/(app)/efectivo/[persona]', { persona: String(employeeId) });
	}

	function countHref(employeeId: number): string {
		return resolve('/(app)/efectivo/[persona]/cuadre', { persona: String(employeeId) });
	}
</script>

<svelte:head>
	<title>Efectivo por entregar · Banquetes Consuelo C</title>
</svelte:head>

{#snippet footer()}
	<p class="total">
		<span>Total por entregar</span><b>{formatPesos(total)}</b>
	</p>
	<p class="deposits">
		<span>Depósitos por devolver (de todos los clientes)</span>
		<b>{formatPesos(depositsToReturn)}</b>
	</p>
{/snippet}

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

	<div class="page">
		{#if 0 === people.length}
			<p class="meta none">Nadie tiene efectivo por entregar.</p>
		{:else if 'A' === variant}
			<ul class="rows">
				{#each people as person (person.employeeId)}
					<li class="row">
						<a class="row__link" href={personHref(person.employeeId)}>
							<span class="row__name">
								<b>{person.name}</b>
								<span class="meta">
									Última entrega: {lastHandoverText(person.lastHandoverDate)}
								</span>
							</span>
							<span class="row__amount">
								<span class="meta">Tiene</span>
								<b>{formatBalance(person.balance)}</b>
							</span>
							<span class="chevron" aria-hidden="true">›</span>
						</a>
						{#if data.canCount}
							<a class="row__count" href={countHref(person.employeeId)}>Cuadrar</a>
						{/if}
					</li>
				{/each}
			</ul>
			{@render footer()}
		{:else}
			<ul class="cards">
				{#each people as person (person.employeeId)}
					<li class="card">
						<div class="card__top">
							<b>{person.name}</b>
							<b class="card__amount">Tiene {formatBalance(person.balance)}</b>
						</div>
						<span class="meta">Última entrega: {lastHandoverText(person.lastHandoverDate)}</span>
						<div class="card__foot">
							<a class="card__action" href={personHref(person.employeeId)}>Ver movimientos</a>
							{#if data.canCount}
								<a class="card__action" href={countHref(person.employeeId)}>Cuadrar</a>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
			{@render footer()}
		{/if}
	</div>
</Screen>

<PrototypeSwitcher variants={VARIANTS} />

<style>
	/* stylelint-disable */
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

	.rows,
	.cards {
		padding: 0;
		margin: 0;
		list-style: none;
	}

	.row {
		display: flex;
		gap: var(--space-4);
		align-items: center;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.row__link {
		display: flex;
		flex: 1;
		gap: var(--space-4);
		align-items: center;
		min-width: 0;
		min-height: 44px;
		padding: var(--space-4) 0;
		font-variant-numeric: tabular-nums;
		color: inherit;
		text-decoration: none;
	}

	.row__name {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
	}

	.row__amount {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		white-space: nowrap;
	}

	.row__amount .meta {
		font-size: var(--text-sm);
	}

	.row :global(.btn),
	.row :global(a.button) {
		min-height: 44px;
	}

	.row__count {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 var(--space-3);
		font-weight: var(--weight-semibold);
		color: var(--text-body);
	}

	.cards {
		display: grid;
		gap: var(--space-4);
	}

	.card {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		padding: var(--space-5) var(--space-5) 0;
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-input);
	}

	.card__top {
		display: flex;
		gap: var(--space-4);
		justify-content: space-between;
	}

	.card__amount {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.card__foot {
		display: flex;
		margin: var(--space-3) calc(-1 * var(--space-5)) 0;
		border-top: var(--border-w-hair) solid var(--border-default);
	}

	.card__action {
		display: flex;
		flex: 1;
		align-items: center;
		justify-content: center;
		min-height: 48px;
		font-weight: var(--weight-semibold);
		color: var(--text-body);
		text-decoration: none;
	}

	.card__action + .card__action {
		border-left: var(--border-w-hair) solid var(--border-default);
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
		margin-top: var(--space-2);
		border-top: var(--border-w-strong) solid var(--border-strong);
	}

	.deposits {
		margin-top: var(--space-9);
		color: var(--text-secondary);
		border-top: var(--border-w-hair) solid var(--border-default);
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	@container (width >= 1024px) {
		.cards {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
