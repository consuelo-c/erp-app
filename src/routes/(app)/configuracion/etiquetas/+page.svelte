<script lang="ts">
	import { enhance } from '$app/forms';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Input from '#lib/components/Input.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ListAction from '#lib/components/ListAction.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import { createMessageErrors } from '#lib/form-errors.svelte.ts';
	import { BANNED, contactCountText, deleteLabelText } from '#lib/contact-labels.ts';
	import type { LabelRow } from '#lib/server/services/contacts.ts';
	import type { SubmitFunction } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let adding = $state(false);
	let renaming = $state<string | null>(null);
	let draft = $state('');
	let deleting = $state<LabelRow | null>(null);
	let isDeleteOpen = $state(false);

	const SAVED_NOTICES: Record<string, string> = {
		crear: 'Etiqueta creada con éxito',
		renombrar: 'Etiqueta renombrada con éxito',
		eliminar: 'Etiqueta eliminada con éxito'
	};

	const errorOf = (action: string) => (action === form?.action ? form.message : undefined);
	const create = createMessageErrors('name', 'message', () => errorOf('crear'));
	const rename = createMessageErrors('name', 'message', () => errorOf('renombrar'));
	const remove = createMessageErrors(null, 'message', () => errorOf('eliminar'));

	function close() {
		adding = false;
		renaming = null;
		draft = '';
	}

	function startAdding() {
		close();
		create.reset();
		adding = true;
	}

	function startRenaming(label: LabelRow) {
		close();
		rename.reset();
		renaming = label.key;
		draft = label.name;
	}

	function startDeleting(label: LabelRow) {
		close();
		remove.reset();
		deleting = label;
		isDeleteOpen = true;
	}

	const submit: SubmitFunction = () => {
		return async ({ result, update }) => {
			if ('success' === result.type) {
				close();
				isDeleteOpen = false;
			}
			await update({ reset: false });
		};
	};
</script>

<svelte:head>
	<title>Etiquetas · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Etiquetas">
			{#snippet actions()}
				{#if !adding}
					<ListAction label="Nueva etiqueta" onclick={startAdding} />
				{/if}
			{/snippet}
		</ScreenHeader>
	{/snippet}

	<UnsavedChangesGuard form="label" />

	{#if form?.saved}
		<Notice tone="success">{SAVED_NOTICES[form.saved]}</Notice>
	{/if}

	<p class="meta labels__intro">
		Marcan a los contactos: proveedores, empleados y clientes. Transportador y Vetado no se
		eliminan.
	</p>

	{#if adding}
		<form
			id="label"
			class="labels__form labels__form--new"
			method="POST"
			action="?/crear"
			novalidate
			use:enhance={create.submit(submit)}
		>
			<FormBanner message={create.errors.banner} />
			<Field label="Nueva etiqueta" id="new-label" error={create.errors.of('name')}>
				<Input
					id="new-label"
					name="name"
					placeholder="Ej. Proveedor de carpas"
					bind:value={draft}
					aria-invalid={undefined !== create.errors.of('name')}
					oninput={() => create.errors.clear('name')}
				/>
			</Field>
			<div class="labels__buttons">
				<Button type="button" variant="outlined" size="md" onclick={close}>Cancelar</Button>
				<Button type="submit" size="md">Agregar</Button>
			</div>
		</form>
	{/if}

	<ul class="labels__rows">
		{#each data.labels as label (label.key)}
			<li class="labels__row">
				{#if renaming === label.key}
					<form
						id="label"
						class="labels__form"
						method="POST"
						action="?/renombrar"
						novalidate
						use:enhance={rename.submit(submit)}
					>
						<FormBanner message={rename.errors.banner} />
						<input type="hidden" name="key" value={label.key} />
						<Field
							label="Nombre de la etiqueta"
							id="label-name"
							hint="{contactCountText(label.contactCount)}: verán el nombre nuevo."
							error={rename.errors.of('name')}
						>
							<Input
								id="label-name"
								name="name"
								bind:value={draft}
								aria-invalid={undefined !== rename.errors.of('name')}
								oninput={() => rename.errors.clear('name')}
							/>
						</Field>
						<div class="labels__buttons">
							<Button type="button" variant="outlined" size="md" onclick={close}>Cancelar</Button>
							<Button type="submit" size="md">Guardar</Button>
						</div>
					</form>
				{:else}
					<span class="labels__label">
						<span class="labels__name" class:labels__name--danger={BANNED === label.key}>
							{label.name}
						</span>
						<span class="meta">{contactCountText(label.contactCount)}</span>
					</span>
					<IconButton
						icon="edit"
						label="Cambiar el nombre de {label.name}"
						onclick={() => startRenaming(label)}
					/>
					{#if label.isBuiltIn}
						<IconButton icon="trash" label="{label.name} no se puede eliminar" disabled />
					{:else}
						<IconButton
							icon="trash"
							label="Eliminar {label.name}"
							onclick={() => startDeleting(label)}
						/>
					{/if}
				{/if}
			</li>
		{/each}
	</ul>

	<p class="note labels__note">Cada cambio queda registrado con tu usuario.</p>
</Screen>

{#if deleting}
	<Modal
		bind:open={isDeleteOpen}
		title="¿Eliminar {deleting.name}?"
		body={deleteLabelText(deleting.name, deleting.contactCount)}
	>
		<form
			id="delete-label"
			method="POST"
			action="?/eliminar"
			novalidate
			use:enhance={remove.submit(submit)}
		>
			<FormBanner message={remove.errors.banner} />
			<input type="hidden" name="key" value={deleting?.key} />
		</form>
		{#snippet actions()}
			<Button type="button" variant="outlined" onclick={() => (isDeleteOpen = false)}>
				Cancelar
			</Button>
			<Button type="submit" form="delete-label" size="md">Eliminar</Button>
		{/snippet}
	</Modal>
{/if}

<style>
	.labels__intro {
		margin: 0 0 var(--space-8);
	}

	.labels__rows {
		padding: 0;
		margin: 0;
		list-style: none;
		border-top: var(--border-w-strong) solid var(--border-strong);
	}

	.labels__row {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		min-height: 60px;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.labels__label {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: var(--space-1);
		min-width: 0;
		padding-block: var(--space-4);
	}

	.labels__name {
		font-weight: var(--weight-semibold);
	}

	.labels__name--danger {
		color: var(--message-error-fg);
	}

	.labels__form {
		flex: 1;
		padding-block: var(--space-6) var(--space-8);
	}

	.labels__form--new {
		border-top: var(--border-w-strong) solid var(--border-strong);
	}

	.labels__buttons {
		display: flex;
		gap: var(--space-5);
		margin-top: var(--space-6);
	}

	.labels__buttons > :global(*) {
		flex: 1;
	}

	.labels__note {
		margin-top: var(--space-6);
	}
</style>
