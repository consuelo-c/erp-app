<script lang="ts">
	// PROTOTYPE (#831) C «Bitácora al final»: the thread is the last section of the screen, after
	// Pagos, drawn on the Historial's rail (Timeline). «Agregar nota» sits by its heading as Pagos'
	// «Registrar pago» does and opens a one-field Modal; changing one's own nota opens the same Modal.
	import Button from '$lib/components/Button.svelte';
	import Field from '$lib/components/Field.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Timeline from '$lib/components/Timeline.svelte';
	import { canChange, ME, stamp, type StubNota } from './stub';

	let { notas: initial }: { notas: StubNota[] } = $props();

	// svelte-ignore state_referenced_locally
	let notas = $state([...initial]);
	let isOpen = $state(false);
	let draft = $state('');
	let editing = $state<StubNota | null>(null);

	function startAdd() {
		editing = null;
		draft = '';
		isOpen = true;
	}

	function startEdit(nota: StubNota) {
		editing = nota;
		draft = nota.text;
		isOpen = true;
	}

	function save() {
		if (editing) {
			editing.text = draft.trim();
			editing.editedAgo = 0;
		} else {
			notas.unshift({ id: Date.now(), author: ME, ago: 0, text: draft.trim() });
		}
		isOpen = false;
	}
</script>

<div class="heading">
	<h2 class="section-title">Notas internas{notas.length ? ` (${notas.length})` : ''}</h2>
	<Button size="sm" inline variant="secondary" onclick={startAdd}>
		<Icon name="plus" />
		Agregar nota
	</Button>
</div>

{#if 0 === notas.length}
	<p class="meta">Sin notas. Solo las ve el equipo.</p>
{:else}
	<Timeline>
		{#each notas as nota (nota.id)}
			<li>
				<p class="timeline__title">{nota.text}</p>
				<p class="timeline__meta meta">
					{nota.author} · {stamp(nota.ago)}{#if undefined !== nota.editedAgo}
						· editada {stamp(nota.editedAgo)}{/if}
					{#if canChange(nota)}
						· <button type="button" class="change" onclick={() => startEdit(nota)}>Cambiar</button>
					{/if}
				</p>
			</li>
		{/each}
	</Timeline>
{/if}

<div class="end"></div>

<Modal
	bind:open={isOpen}
	title={editing ? 'Cambiar nota' : 'Agregar nota'}
	body={editing
		? 'Puedes cambiarla hasta 72 horas después de escribirla; queda marcada como editada.'
		: 'La ve todo el equipo, nunca el cliente. No se puede borrar.'}
>
	<Field label="Nota" id="nota">
		<textarea id="nota" rows="4" bind:value={draft}></textarea>
	</Field>
	{#snippet actions()}
		<Button type="button" variant="secondary" onclick={() => (isOpen = false)}>Cancelar</Button>
		<Button type="button" size="md" disabled={'' === draft.trim()} onclick={save}>Guardar</Button>
	{/snippet}
</Modal>

<style>
	.heading {
		display: flex;
		gap: var(--space-6);
		align-items: center;
		padding-top: var(--space-11);
		margin-bottom: var(--space-6);
	}

	.heading .section-title {
		margin: 0;
	}

	p {
		margin: 0;
		line-height: 1.4;
	}

	.change {
		padding: 0;
		font: inherit;
		color: var(--link);
		cursor: pointer;
		background: none;
		border: 0;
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

	.end {
		height: var(--space-14);
	}
</style>
