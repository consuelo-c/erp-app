<script lang="ts">
	import type { SubmitFunction } from '@sveltejs/kit';
	import { enhance } from '$app/forms';
	import Button from '$lib/components/Button.svelte';
	import Field from '$lib/components/Field.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Timeline from '$lib/components/Timeline.svelte';
	import { formatInstant } from '$lib/datetime';
	import type { Note } from '$lib/server/services/notes';

	// «Notas internas», the last section of a record's screen, and its two dialogs. «Agregar nota»
	// lives in the screen's «…» menu, which opens it through `isAddOpen`; both dialogs post to the
	// screen's own `?/agregarNota` and `?/cambiarNota`, which answer with the service's refusal.
	interface Props {
		notes: Note[];
		isAddOpen: boolean;
		addMessage?: string;
		changeMessage?: string;
		// Despachos offline: «Cambiar» stays in sight, greyed, as its other writes do.
		isOffline?: boolean;
		// Posted as `id` when the screen's URL doesn't name the record: Caja's movement, Nómina's run.
		recordId?: number;
	}

	let {
		notes,
		isAddOpen = $bindable(),
		addMessage,
		changeMessage,
		isOffline = false,
		recordId
	}: Props = $props();

	// Caja draws the thread twice, the phone's view and the desktop's panel: each posts its own forms.
	const uid = $props.id();
	const addFormId = `${uid}-add-note`;
	const changeFormId = `${uid}-change-note`;

	let text = $state('');
	let changing = $state<Note | null>(null);
	let isChangeOpen = $state(false);

	// Each opening starts from a blank nota; the dialog keeps its text while a refusal shows.
	$effect.pre(() => {
		if (isAddOpen) {
			text = '';
		}
	});

	function startChange(note: Note) {
		changing = note;
		text = note.text;
		isChangeOpen = true;
	}

	function closeOnSuccess(close: () => void): SubmitFunction {
		return () =>
			async ({ result, update }) => {
				if ('success' === result.type) {
					close();
				}
				await update({ reset: false });
			};
	}
</script>

<section class="notes">
	<h2 class="section-title">Notas internas ({notes.length})</h2>
	{#if 0 === notes.length}
		<p class="meta">Sin notas. Solo las ve el equipo.</p>
	{:else}
		<Timeline>
			{#each notes as note (note.id)}
				<li>
					<p class="notes__text">{note.text}</p>
					<p class="timeline__meta">
						{note.author} · {formatInstant(note.createdAt)}{#if null !== note.editedAt}
							· editada {formatInstant(note.editedAt)}{/if}{#if note.canChange}
							·
							<button
								type="button"
								class="notes__change"
								disabled={isOffline}
								onclick={() => startChange(note)}
							>
								Cambiar
							</button>{/if}
					</p>
				</li>
			{/each}
		</Timeline>
	{/if}
</section>

{#snippet noteField(id: string, message: string | undefined)}
	<Field label="Nota" {id} error={message}>
		<textarea
			class="notes__input"
			{id}
			name="text"
			rows="4"
			aria-invalid={message ? 'true' : undefined}
			required
			bind:value={text}></textarea>
	</Field>
{/snippet}

<Modal
	bind:open={isAddOpen}
	title="Agregar nota"
	body="La ve todo el equipo, nunca el cliente. No se puede borrar."
>
	<form
		id={addFormId}
		method="POST"
		action="?/agregarNota"
		use:enhance={closeOnSuccess(() => (isAddOpen = false))}
	>
		{#if undefined !== recordId}
			<input type="hidden" name="id" value={recordId} />
		{/if}
		{@render noteField(`${addFormId}-text`, addMessage)}
	</form>
	{#snippet actions()}
		<Button type="button" variant="secondary" onclick={() => (isAddOpen = false)}>Cancelar</Button>
		<Button type="submit" form={addFormId} size="md" disabled={'' === text.trim()}>Guardar</Button>
	{/snippet}
</Modal>

{#if changing}
	<Modal
		bind:open={isChangeOpen}
		title="Cambiar nota"
		body="Puedes cambiarla hasta 72 horas después de escribirla; queda marcada como editada."
	>
		<form
			id={changeFormId}
			method="POST"
			action="?/cambiarNota"
			use:enhance={closeOnSuccess(() => (isChangeOpen = false))}
		>
			<input type="hidden" name="note_id" value={changing.id} />
			{@render noteField(`${changeFormId}-text`, changeMessage)}
		</form>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (isChangeOpen = false)}>
				Cancelar
			</Button>
			<Button type="submit" form={changeFormId} size="md" disabled={'' === text.trim()}>
				Guardar
			</Button>
		{/snippet}
	</Modal>
{/if}

<style>
	p {
		margin: 0;
	}

	.notes {
		padding-bottom: var(--space-14);
	}

	.notes__text {
		font-size: var(--text-base);
		line-height: 1.4;
		white-space: pre-line;
	}

	.notes__change {
		padding: 0;
		font: inherit;
		color: var(--link);
		cursor: pointer;
		background: none;
		border: 0;
	}

	.notes__change:disabled {
		color: var(--text-secondary);
		cursor: not-allowed;
	}

	.notes__input {
		box-sizing: border-box;
		width: 100%;
		padding: var(--space-6) var(--space-7);
		margin: 0;
		font: var(--type-input);
		color: var(--text-body);
		resize: vertical;
		outline: none;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-input);
	}

	.notes__input:focus-visible {
		border-color: var(--border-strong);
	}
</style>
