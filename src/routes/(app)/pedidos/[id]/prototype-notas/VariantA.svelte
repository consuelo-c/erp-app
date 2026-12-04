<script lang="ts">
	// PROTOTYPE (#831) A «Hilo en la página»: where today's single nota sits, a box to write on top,
	// then the thread newest first, open on the page; a long thread shows 3 and «Ver todas».
	// Changing one's own nota is inline, in place.
	import Button from '$lib/components/Button.svelte';
	import IconButton from '$lib/components/IconButton.svelte';
	import { canChange, ME, stamp, type StubNota } from './stub';

	let { notas: initial }: { notas: StubNota[] } = $props();

	// svelte-ignore state_referenced_locally
	let notas = $state([...initial]);
	let draft = $state('');
	let editingId = $state<number | null>(null);
	let editText = $state('');
	let isAllShown = $state(false);

	const shown = $derived(isAllShown ? notas : notas.slice(0, 3));

	function add() {
		notas.unshift({ id: Date.now(), author: ME, ago: 0, text: draft.trim() });
		draft = '';
	}

	function startEdit(nota: StubNota) {
		editingId = nota.id;
		editText = nota.text;
	}

	function saveEdit(nota: StubNota) {
		nota.text = editText.trim();
		nota.editedAgo = 0;
		editingId = null;
	}
</script>

<h2 class="section-title">Notas internas{notas.length ? ` (${notas.length})` : ''}</h2>

<div class="composer">
	<textarea rows="2" placeholder="Escribe una nota para el equipo" bind:value={draft}></textarea>
	<Button size="sm" inline disabled={'' === draft.trim()} onclick={add}>Agregar nota</Button>
</div>

{#if 0 === notas.length}
	<p class="meta empty">Sin notas. Lo que escribas aquí no lo ve el cliente.</p>
{:else}
	<ul class="thread">
		{#each shown as nota (nota.id)}
			<li>
				<div class="head">
					<span class="meta">
						<b>{nota.author}</b> · {stamp(nota.ago)}{#if undefined !== nota.editedAgo}
							· editada {stamp(nota.editedAgo)}{/if}
					</span>
					{#if canChange(nota) && editingId !== nota.id}
						<IconButton icon="edit" label="Cambiar nota" onclick={() => startEdit(nota)} />
					{/if}
				</div>
				{#if editingId === nota.id}
					<textarea rows="3" bind:value={editText}></textarea>
					<div class="edit-actions">
						<Button size="sm" inline variant="secondary" onclick={() => (editingId = null)}
							>Cancelar</Button
						>
						<Button
							size="sm"
							inline
							disabled={'' === editText.trim()}
							onclick={() => saveEdit(nota)}>Guardar</Button
						>
					</div>
				{:else}
					<p>{nota.text}</p>
				{/if}
			</li>
		{/each}
	</ul>
	{#if 3 < notas.length && !isAllShown}
		<Button size="sm" variant="secondary" onclick={() => (isAllShown = true)}
			>Ver las {notas.length} notas</Button
		>
	{/if}
{/if}

<div class="gap"></div>

<style>
	.composer {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		align-items: flex-end;
		margin-bottom: var(--space-8);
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

	.thread {
		padding: 0;
		margin: 0 0 var(--space-6);
		list-style: none;
	}

	.thread > li {
		padding: var(--space-5) 0;
		border-top: var(--border-w) solid var(--border-default);
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 32px;
	}

	p {
		margin: var(--space-2) 0 0;
		line-height: 1.4;
	}

	.empty {
		margin: 0;
	}

	.edit-actions {
		display: flex;
		gap: var(--space-4);
		justify-content: flex-end;
		margin-top: var(--space-4);
	}

	.gap {
		height: var(--space-9);
	}
</style>
