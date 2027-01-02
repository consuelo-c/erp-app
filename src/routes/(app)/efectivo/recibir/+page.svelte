<!-- PROTOTYPE: throwaway /efectivo/recibir, three layout variants. No real mutation. -->
<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import Input from '#lib/components/Input.svelte';
	import Select from '#lib/components/Select.svelte';
	import Textarea from '#lib/components/Textarea.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import PrototypeSwitcher from '#lib/components/PrototypeSwitcher.svelte';
	import { formatBalance, formatPesos, formatPesosInputAt } from '#lib/format.ts';
	import { handoverWarning } from '#lib/handover-warning.ts';
	import { parsePesos } from '#lib/payroll.ts';
	import CashStatementView from '../CashStatementView.svelte';
	import LatestCuadreNotice from '../../LatestCuadreNotice.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');
	const rol = $derived(page.url.searchParams.get('rol') ?? 'gerente');
	const canPickReceiver = $derived('gerente' === rol);

	// The receiver: the manager/admin choose, a sales rep is always themselves.
	let receiverId = $state('');
	const receiverOptions = $derived(data.receivers ?? []);
	$effect(() => {
		if ('' === receiverId) receiverId = String(data.defaultReceiver ?? receiverOptions[0]?.employeeId ?? '');
	});
	const receiverName = $derived(
		receiverOptions.find(({ employeeId }) => String(employeeId) === receiverId)?.name ?? 'Usted'
	);

	const giver = $derived(data.giver);
	let amountText = $state('');
	// svelte-ignore state_referenced_locally
	let handoverDate = $state(data.today);
	let note = $state('');
	let saved = $state<string | null>(null);

	const amount = $derived(parsePesos(amountText));
	const warning = $derived(handoverWarning(amountText, giver?.balance ?? 0));
	const remaining = $derived((giver?.balance ?? 0) - amount);
	const giverCuadre = $derived(giver ? (data.latestCuadres[giver.employeeId] ?? null) : null);
	const receiverCuadre = $derived(data.latestCuadres[Number(receiverId)] ?? null);

	function hrefFor(de: number) {
		const url = new URL(page.url);
		url.searchParams.set('de', String(de));
		return url.pathname + url.search;
	}
	function resetHref() {
		const url = new URL(page.url);
		url.searchParams.delete('de');
		return url.pathname + url.search;
	}

	function save(event: SubmitEvent) {
		event.preventDefault();
		saved = `Se guardaría: De ${giver?.name} · A ${receiverName} · ${formatPesos(amount)} · ${handoverDate} · Queda con ${formatBalance(remaining)}${note ? ` · Nota: ${note}` : ''}`;
	}

	function onAmount(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		const { text, caret } = formatPesosInputAt(input.value, input.selectionStart ?? input.value.length);
		input.value = text;
		input.setSelectionRange(caret, caret);
		amountText = text;
	}
</script>

<svelte:head>
	<title>Recibir efectivo · Banquetes Consuelo C</title>
</svelte:head>

<!-- «De» as a GET form so the statement reloads (keeps variant and rol). -->
{#snippet deSelect()}
	<form method="get" novalidate onchange={(event) => event.currentTarget.requestSubmit()}>
		<input type="hidden" name="variant" value={variant} />
		<input type="hidden" name="rol" value={rol} />
		<Field label="De" id="de">
			<Select id="de" name="de" value={String(giver?.employeeId ?? '')}>
				{#each data.givers as person (person.employeeId)}
					<option value={String(person.employeeId)}>{person.name}</option>
				{/each}
			</Select>
		</Field>
	</form>
{/snippet}

{#snippet aSelect()}
	{#if canPickReceiver}
		<Field label="A" id="receiver">
			<Select id="receiver" name="receiver" bind:value={receiverId}>
				{#each receiverOptions as option (option.employeeId)}
					<option value={String(option.employeeId)}>{option.name}</option>
				{/each}
			</Select>
		</Field>
	{/if}
{/snippet}

{#snippet amountFields()}
	<div class="form-stack">
		<div class="field-row">
			<Field label="Monto" id="amount" hint={warning ? over : undefined}>
				<Input id="amount" name="amount" inputmode="numeric" placeholder="$0" value={amountText} oninput={onAmount} required />
			</Field>
			<Field label="Fecha" id="handover_date">
				<Input id="handover_date" name="handover_date" type="date" bind:value={handoverDate} required />
			</Field>
		</div>
		<LatestCuadreNotice line={giverCuadre} date={handoverDate} />
		<LatestCuadreNotice line={canPickReceiver ? receiverCuadre : null} date={handoverDate} />
		<p class="meta" class:negative={remaining < 0} aria-live="polite">
			Queda con {formatBalance(remaining)}
		</p>
		<Field label="Nota (opcional)" id="note">
			<Textarea id="note" name="note" bind:value={note} placeholder="Ej. Viene con el sobre del #1061" />
		</Field>
	</div>
{/snippet}

{#snippet over()}
	<span class="negative">{warning}</span>
{/snippet}

{#snippet actions()}
	<div class="screen__action">
		<Button href={resolve('/(app)/efectivo')} variant="outlined">Cancelar</Button>
		<Button type="submit">Guardar entrega</Button>
	</div>
	{#if saved}<p class="stub" role="status">{saved}</p>{/if}
{/snippet}

<Screen>
	{#snippet header()}
		<ScreenHeader title="Recibir efectivo" backHref={resolve('/(app)/efectivo')} />
	{/snippet}

	{#if null === giver}
		<p class="meta">Nadie tiene efectivo por entregar.</p>
	{:else if 'A' === variant}
		<!-- A: today's form, De first, statement inline under it. -->
		{@render deSelect()}
		{#if data.statement}
			<CashStatementView statement={data.statement} name={giver.name} />
		{/if}
		<form id="handover" class="stack" novalidate onsubmit={save}>
			{@render aSelect()}
			{@render amountFields()}
			{@render actions()}
		</form>
	{:else if 'B' === variant}
		<!-- B: two steps. 1) pick De from big rows; 2) statement + amount form. -->
		{#if !data.picked}
			<h2 class="section-title">¿Quién te entrega?</h2>
			<ul class="detail-list">
				{#each data.givers as person (person.employeeId)}
					<li class="detail-list__row--plain pick">
						<a class="pick__link" href={hrefFor(person.employeeId)}>
							<span>{person.name}</span>
							<span class="meta">Tiene {formatBalance(person.balance)}</span>
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="meta step">
				Paso 2 de 2 · De <strong>{giver.name}</strong> ·
				<a href={resetHref()}>Cambiar</a>
			</p>
			{#if data.statement}
				<CashStatementView statement={data.statement} name={giver.name} />
			{/if}
			<h2 class="section-title">Entrega</h2>
			<form id="handover" class="stack" novalidate onsubmit={save}>
				{@render aSelect()}
				{@render amountFields()}
				{@render actions()}
			</form>
		{/if}
	{:else}
		<!-- C: side by side; statement as a summary panel, collapsed into <details> on phones. -->
		<div class="split">
			<div class="split__form">
				{@render deSelect()}
				<form id="handover" novalidate onsubmit={save}>
				{@render aSelect()}
				<details class="summary summary--phone">
					<summary>Tiene {formatBalance(giver.balance)} · Ver estado</summary>
					{#if data.statement}<CashStatementView statement={data.statement} name={giver.name} />{/if}
				</details>
				{@render amountFields()}
				{@render actions()}
				</form>
			</div>
			<aside class="summary summary--wide" aria-label="Estado de efectivo">
				<p class="summary__figure">{formatBalance(giver.balance)}</p>
				<p class="meta">Tiene {giver.name}</p>
				{#if data.statement}<CashStatementView statement={data.statement} name={giver.name} />{/if}
			</aside>
		</div>
	{/if}
</Screen>

<PrototypeSwitcher
	current={variant}
	variants={[
		{ key: 'A', name: 'Formulario con estado' },
		{ key: 'B', name: 'Dos pasos' },
		{ key: 'C', name: 'Panel lateral' }
	]}
/>

<style>
	.negative {
		color: var(--message-warning-fg);
	}
	.field-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--control-gap);
	}
	.field-row > :global(*) {
		flex: 1 1 140px;
		min-width: 0;
	}
	.stack {
		margin-top: var(--space-9);
	}
	.stub {
		padding: var(--space-5);
		margin-top: var(--space-5);
		overflow-wrap: anywhere;
		background: var(--message-warning-bg, #fff0c7);
		border-radius: 6px;
	}
	.pick__link {
		display: flex;
		flex: 1;
		gap: var(--space-5);
		align-items: center;
		justify-content: space-between;
		min-height: 48px;
		color: inherit;
		text-decoration: none;
	}
	.step {
		margin-bottom: var(--space-9);
	}
	.split {
		display: block;
	}
	.split__form {
		display: grid;
		gap: var(--field-gap, 14px);
		min-width: 0;
	}
	.summary--wide {
		display: none;
	}
	.summary--phone {
		margin: var(--space-5) 0;
	}
	.summary--phone summary {
		min-height: 48px;
		font-weight: 600;
		cursor: pointer;
	}
	.summary__figure {
		margin: 0;
		font: var(--type-net);
	}
	@media (min-width: 900px) {
		.split {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			gap: var(--space-12, 24px);
			align-items: start;
		}
		.summary--phone {
			display: none;
		}
		.summary--wide {
			display: block;
			padding: var(--space-8);
			background: var(--surface-card, #fff);
			border: 1px solid var(--line-soft, #dad4ca);
			border-radius: 16px;
		}
	}
</style>
