<script lang="ts">
	// PROTOTYPE (#831) B «Resumen y hoja»: right under the client, one row with the count and the
	// latest nota; tapping it opens a bottom sheet with the whole thread as a chat (one's own on the
	// right) and the box to write pinned at its foot. Changing one's own nota refills that box.
	import BottomSheet from '$lib/components/BottomSheet.svelte';
	import Button from '$lib/components/Button.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { canChange, ME, stamp, type StubNota } from './stub';

	let { notas: initial }: { notas: StubNota[] } = $props();

	// svelte-ignore state_referenced_locally
	let notas = $state([...initial]);
	let isOpen = $state(false);
	let draft = $state('');
	let editing = $state<StubNota | null>(null);

	const latest = $derived(notas[0]);
	// Oldest at the top, like a chat: the newest sits right above the box.
	const chat = $derived([...notas].reverse());

	function send() {
		if (editing) {
			editing.text = draft.trim();
			editing.editedAgo = 0;
			editing = null;
		} else {
			notas.unshift({ id: Date.now(), author: ME, ago: 0, text: draft.trim() });
		}
		draft = '';
	}

	function startEdit(nota: StubNota) {
		editing = nota;
		draft = nota.text;
	}
</script>

<button type="button" class="summary" onclick={() => (isOpen = true)}>
	<Icon name="clipboard" />
	<span class="body">
		{#if latest}
			<b>Notas internas ({notas.length})</b>
			<span class="meta line">{latest.author}: {latest.text}</span>
		{:else}
			<b>Notas internas</b>
			<span class="meta line">Sin notas · toca para escribir una</span>
		{/if}
	</span>
	<span aria-hidden="true">›</span>
</button>

<BottomSheet bind:open={isOpen} title="Notas internas">
	<p class="meta hint">Solo las ve el equipo, nunca el cliente.</p>
	<ol class="chat">
		{#each chat as nota (nota.id)}
			<li class={['bubble', ME === nota.author && 'bubble--mine']}>
				<span class="meta">
					{ME === nota.author ? 'Tú' : nota.author} · {stamp(
						nota.ago
					)}{#if undefined !== nota.editedAgo}
						· editada{/if}
				</span>
				<p>{nota.text}</p>
				{#if canChange(nota)}
					<button type="button" class="change" onclick={() => startEdit(nota)}>Cambiar</button>
				{/if}
			</li>
		{:else}
			<li class="meta">Todavía no hay notas.</li>
		{/each}
	</ol>
	<div class="composer">
		{#if editing}
			<span class="meta editing"
				>Cambiando tu nota · <button
					type="button"
					class="change"
					onclick={() => ((editing = null), (draft = ''))}>cancelar</button
				></span
			>
		{/if}
		<textarea rows="2" placeholder="Escribe una nota" bind:value={draft}></textarea>
		<Button size="sm" inline disabled={'' === draft.trim()} onclick={send}
			>{editing ? 'Guardar' : 'Enviar'}</Button
		>
	</div>
</BottomSheet>

<style>
	.summary {
		box-sizing: border-box;
		display: flex;
		gap: var(--space-6);
		align-items: center;
		width: 100%;
		min-height: 56px;
		padding: var(--space-5) var(--space-7);
		margin: 0 0 var(--space-11);
		font: inherit;
		color: var(--text-body);
		text-align: left;
		cursor: pointer;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-input);
	}

	.body {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.line {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.hint {
		margin: 0 0 var(--space-6);
	}

	.chat {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		max-height: 50vh;
		padding: 0;
		margin: 0 0 var(--space-6);
		overflow-y: auto;
		list-style: none;
	}

	.bubble {
		align-self: flex-start;
		max-width: 85%;
		padding: var(--space-4) var(--space-6);
		background: var(--surface-page, #f2f2f2);
		border-radius: var(--radius-input);
	}

	.bubble--mine {
		align-self: flex-end;
		background: color-mix(in srgb, var(--link) 12%, transparent);
	}

	.bubble p {
		margin: var(--space-2) 0 0;
		line-height: 1.4;
	}

	.change {
		padding: 0;
		margin-top: var(--space-2);
		font: inherit;
		color: var(--link);
		cursor: pointer;
		background: none;
		border: 0;
	}

	.composer {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		align-items: flex-end;
	}

	.editing {
		align-self: flex-start;
	}

	textarea {
		box-sizing: border-box;
		width: 100%;
		padding: var(--space-6) var(--space-7);
		font: var(--type-input);
		color: var(--text-body);
		resize: vertical;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-input);
	}
</style>
