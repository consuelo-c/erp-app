<script lang="ts">
	import { resolve } from '$app/paths';
	import Choice from '$lib/components/Choice.svelte';
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import { formatPhone } from '$lib/phone';
	import type { ClientCandidate } from '$lib/server/services/contacts';
	import { moveThroughResults } from './order-form';

	interface Props {
		choice: number | 'new' | null;
		picked: ClientCandidate | null;
		onpick: (candidate: ClientCandidate) => void;
		onnew: () => void;
		lockedNote?: string;
		error?: string;
	}

	let {
		choice = $bindable(),
		picked = $bindable(),
		onpick,
		onnew,
		lockedNote = '',
		error
	}: Props = $props();

	const SEARCH_ID = 'client-search';

	let query = $state('');
	let candidates = $state<ClientCandidate[]>([]);
	let clientList: HTMLElement | undefined = $state();

	const clientOptions = $derived.by(() => {
		const own = 'new' === choice ? null : picked;
		if (null === own || candidates.some((candidate) => own.id === candidate.id)) {
			return candidates;
		}
		return [own, ...candidates];
	});

	let searchTimer: ReturnType<typeof setTimeout> | undefined;

	function searchClients() {
		clearTimeout(searchTimer);
		const typed = query.trim();
		if ('' === typed) {
			candidates = [];
			return;
		}
		searchTimer = setTimeout(async () => {
			const params = new URLSearchParams({ texto: typed });
			const response = await fetch(`${resolve('/pedidos/clientes')}?${params}`);
			if (response.ok && typed === query.trim()) {
				candidates = await response.json();
			}
		}, 300);
	}

	function pick(candidate: ClientCandidate) {
		choice = candidate.id;
		picked = candidate;
		onpick(candidate);
	}

	function pickNew() {
		choice = 'new';
		onnew();
	}

	function clientRadios(): Iterable<HTMLInputElement> {
		return clientList?.querySelectorAll<HTMLInputElement>('input[type="radio"]') ?? [];
	}

	// Enter would submit the form: it picks the first contact found instead. Down goes to the cards.
	function keyInSearch(event: KeyboardEvent) {
		if ('Enter' !== event.key) {
			moveThroughResults(event, event.currentTarget as HTMLElement, clientRadios());
			return;
		}
		event.preventDefault();
		if (candidates.length) {
			pick(candidates[0]);
		}
	}

	function keyInCards(event: KeyboardEvent) {
		if ('Enter' === event.key) {
			event.preventDefault();
			(event.target as HTMLElement).click();
			return;
		}
		moveThroughResults(event, document.getElementById(SEARCH_ID), clientRadios());
	}

	function addressOf(candidate: ClientCandidate): string {
		return [candidate.address1, candidate.address2].filter(Boolean).join(', ');
	}
</script>

{#if !lockedNote}
	<Field label="Buscar cliente" id={SEARCH_ID}>
		<Input
			id={SEARCH_ID}
			type="search"
			autocomplete="off"
			placeholder="Buscar por nombre, teléfono o dirección"
			bind:value={query}
			oninput={searchClients}
			onkeydown={keyInSearch}
		/>
	</Field>
{/if}

<Choice aria-label="Escoge el cliente" layout="none">
	<div class="clients__list" bind:this={clientList}>
		{#each clientOptions as candidate (candidate.id)}
			<label class="client">
				<input
					type="radio"
					name="client"
					checked={candidate.id === choice}
					disabled={'' !== lockedNote}
					onchange={() => pick(candidate)}
					onkeydown={keyInCards}
				/>
				<span class="client__text">
					<span class="client__name">{candidate.fullName}</span>
					<span class="meta">{formatPhone(candidate.phone)}</span>
					{#if candidate.address1}
						<span class="meta">{addressOf(candidate)}</span>
					{/if}
				</span>
			</label>
		{/each}
		{#if !lockedNote}
			<label class="client">
				<input
					type="radio"
					name="client"
					checked={'new' === choice}
					onchange={pickNew}
					onkeydown={keyInCards}
				/>
				<span class="client__text">
					<span class="client__name">Cliente nuevo</span>
					<span class="meta">Con el teléfono y el nombre que escribas</span>
				</span>
			</label>
		{/if}
	</div>
	{#if lockedNote}
		<p class="note">{lockedNote}</p>
	{/if}
	{#if error}
		<p class="field-error">{error}</p>
	{/if}
</Choice>

{#if 'new' !== choice && picked?.isBanned}
	<Notice tone="warning">⚠ Cliente vetado. Puedes continuar igual.</Notice>
{/if}

<style>
	.note {
		margin-top: var(--space-3);
	}

	.field-error {
		margin: var(--space-3) 0 0;
		font-size: var(--text-xs);
		color: var(--error-fg);
	}
</style>
