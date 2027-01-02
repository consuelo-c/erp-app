<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import Select from '#lib/components/Select.svelte';
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import { formatBalance } from '#lib/format.ts';
	import CashStatementView from '../CashStatementView.svelte';
	import Shared from './Shared.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');
	const person = $derived(data.person);
	const statement = $derived(data.statement);
	const backHref = resolve('/(app)/efectivo');

	function pickHref(id: string): string {
		const url = new URL(page.url);
		if ('' === id) url.searchParams.delete('persona');
		else url.searchParams.set('persona', id);
		return url.pathname + url.search;
	}

	function pick(event: Event) {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- prototype
		goto(pickHref((event.currentTarget as HTMLSelectElement).value), { keepFocus: true });
	}
</script>

<svelte:head><title>Cuadrar · Banquetes Consuelo C</title></svelte:head>

{#snippet picker()}
	<Field label="Persona" id="persona">
		<Select id="persona" onchange={pick}>
			<option value="">Elija una persona</option>
			{#each data.people as candidate (candidate.employeeId)}
				<option value={candidate.employeeId} selected={candidate.employeeId === person?.employeeId}>
					{candidate.name} · {formatBalance(candidate.balance)}
				</option>
			{/each}
		</Select>
	</Field>
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Cuadrar" {backHref} />
	{/snippet}

	{#if 'A' === variant}
		<p class="meta lead">Elija a quién cuadrar, cuente su efectivo y escriba cuánto hay.</p>
		<div class="stack">
			{@render picker()}
			{#if person && statement}
				<Shared personId={person.employeeId} name={person.name} balance={person.balance} {form} />
				<CashStatementView {statement} name={person.name} />
			{/if}
		</div>
	{:else if 'B' === variant}
		{#if !person || !statement}
			<p class="meta lead">Paso 1 de 2 · ¿A quién va a cuadrar?</p>
			<ul class="detail-list people">
				{#each data.people as candidate (candidate.employeeId)}
					<li>
						<a class="person" href={pickHref(String(candidate.employeeId))}>
							<span>{candidate.name}</span>
							<b class="nowrap">{formatBalance(candidate.balance)}</b>
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="meta lead">Paso 2 de 2 · Cuenta el efectivo de {person.name}.</p>
			<div class="stack">
				<Button href={pickHref('')} variant="outlined">Cambiar persona</Button>
				<Shared personId={person.employeeId} name={person.name} balance={person.balance} {form} />
			</div>
		{/if}
	{:else}
		<div class="stack">
			{@render picker()}
			{#if person && statement}
				<Shared
					personId={person.employeeId}
					name={person.name}
					balance={person.balance}
					{form}
					big
					hideHave
				/>
				<details class="statement-fold">
					<summary>Ver cuenta de {person.name} · Tiene {formatBalance(person.balance)}</summary>
					<CashStatementView {statement} name={person.name} />
				</details>
			{/if}
		</div>
	{/if}
</Screen>

<PrototypeSwitcher
	current={variant}
	variants={[
		{ key: 'A', name: 'Formulario con selector' },
		{ key: 'B', name: 'Dos pasos' },
		{ key: 'C', name: 'Diferencia primero' }
	]}
/>

<style>
	.lead {
		margin: 0 0 var(--space-6);
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-7);
		min-width: 0;
	}
	.person {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		min-height: 48px;
		color: inherit;
		text-decoration: none;
		font-variant-numeric: tabular-nums;
	}
	.nowrap {
		white-space: nowrap;
	}
	.statement-fold summary {
		min-height: 48px;
		display: flex;
		align-items: center;
		cursor: pointer;
		font-weight: 600;
	}
</style>
