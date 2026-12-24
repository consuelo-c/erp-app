<script lang="ts">
	import Textarea from '#lib/components/Textarea.svelte';
	import type { SubmitFunction } from '$app/forms';
	import { enhance } from '$app/forms';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Timeline from '#lib/components/Timeline.svelte';
	import { formatInstant } from '#lib/datetime.ts';
	import { createMessageErrors } from '#lib/form-errors.svelte.ts';
	import type { FormErrors } from '#lib/form-errors.svelte.ts';
	import type { Note } from '#lib/server/services/notes.ts';

	interface Props {
		notes: Note[];
		isAddOpen: boolean;
		addMessage?: string;
		changeMessage?: string;
		isOffline?: boolean;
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

	const uid = $props.id();
	const addFormId = `${uid}-add-note`;
	const changeFormId = `${uid}-change-note`;

	const add = createMessageErrors('text', 'addNoteMessage', () => addMessage);
	const change = createMessageErrors('text', 'changeNoteMessage', () => changeMessage);

	let text = $state('');
	let changing = $state<Note | null>(null);
	let isChangeOpen = $state(false);

	$effect.pre(() => {
		if (isAddOpen) {
			text = '';
			add.reset();
		}
	});

	function startChange(note: Note) {
		changing = note;
		text = note.text;
		isChangeOpen = true;
		change.reset();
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

{#snippet noteField(id: string, errors: FormErrors)}
	<Field label="Nota" {id} error={errors.of('text')}>
		<Textarea
			{id}
			name="text"
			aria-invalid={undefined !== errors.of('text')}
			required
			oninput={() => errors.clear('text')}
			bind:value={text}
		/>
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
		novalidate
		use:enhance={add.submit(closeOnSuccess(() => (isAddOpen = false)))}
	>
		<FormBanner message={add.errors.banner} />
		{#if undefined !== recordId}
			<input type="hidden" name="id" value={recordId} />
		{/if}
		{@render noteField(`${addFormId}-text`, add.errors)}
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
			novalidate
			use:enhance={change.submit(closeOnSuccess(() => (isChangeOpen = false)))}
		>
			<FormBanner message={change.errors.banner} />
			<input type="hidden" name="note_id" value={changing.id} />
			{@render noteField(`${changeFormId}-text`, change.errors)}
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
		font-weight: var(--weight-semibold);
		color: var(--sand);
		text-decoration: underline var(--brand-yellow) 2px;
		text-underline-offset: 3px;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.notes__change:disabled {
		color: var(--text-secondary);
		cursor: not-allowed;
	}

	.notes__change:hover:not(:disabled) {
		color: var(--sand-hover);
		text-decoration-color: var(--sand);
	}
</style>
