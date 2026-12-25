<script lang="ts">
	import Textarea from '#lib/components/Textarea.svelte';
	import { resolve } from '$app/paths';
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Field from '#lib/components/Field.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Input from '#lib/components/Input.svelte';
	import SearchInput from '#lib/components/SearchInput.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import { formatIdNumber } from '#lib/format.ts';
	import { formatPhone } from '#lib/phone.ts';
	import { formatWhatsapp } from '#lib/whatsapp.ts';
	import EmployeeForm from '../EmployeeForm.svelte';
	import type { ContactCandidate } from '#lib/server/services/employees.ts';
	import type { SubmitFunction } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const value = (name: string) => String(form?.values[name] ?? '');

	let phone = $state(value('phone'));
	let whatsapp = $state(value('whatsapp'));
	let fullName = $state(value('full_name'));
	let documentId = $state(value('document_id'));
	let picked = $state<{ id: number; fullName: string } | null>(
		value('contact_id') ? { id: Number(value('contact_id')), fullName: value('full_name') } : null
	);
	let candidates = $state<ContactCandidate[]>([]);

	let typing: ReturnType<typeof setTimeout> | undefined;
	let latestSearch = '';

	function searchSoon(event: Event & { currentTarget: HTMLInputElement }) {
		const search = event.currentTarget.value;
		latestSearch = search;
		clearTimeout(typing);
		typing = setTimeout(() => searchContacts(search), 300);
	}

	async function searchContacts(search: string) {
		const query = new URLSearchParams({ texto: search });
		const response = await fetch(`${resolve('/(app)/personal/nuevo/contacto')}?${query}`);
		const found: ContactCandidate[] = response.ok ? await response.json() : [];
		if (search === latestSearch) {
			candidates = found;
		}
	}

	function pick(candidate: ContactCandidate) {
		picked = { id: candidate.id, fullName: candidate.fullName };
		phone = formatPhone(candidate.phone);
		whatsapp = candidate.whatsapp ? formatWhatsapp(candidate.whatsapp) : '';
		fullName = candidate.fullName;
		documentId = candidate.documentId ? formatIdNumber(candidate.documentId) : '';
		candidates = [];
	}

	let confirmOpen = $state(false);

	function confirmCreate() {
		confirmOpen = true;
	}

	const closeConfirm: SubmitFunction = () => {
		return async ({ update }) => {
			await update();
			confirmOpen = false;
		};
	};
</script>

<svelte:head>
	<title>Nuevo empleado · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Nuevo empleado" backHref={resolve('/(app)/personal')} />
	{/snippet}

	<UnsavedChangesGuard form="employee" />

	<div class="lookup">
		<Field
			label="Buscar en Contactos"
			id="contact_search"
			hint="Por nombre, teléfono, correo o cédula. Si no está, llena los datos y se crea."
		>
			<label class="search">
				<Icon name="search" />
				<SearchInput id="contact_search" placeholder="Ej. Carlos o 310 442" oninput={searchSoon} />
			</label>
		</Field>
		{#if picked}
			<div class="picked">
				<span class="meta">✓ Se usará el contacto de <strong>{picked.fullName}</strong></span>
				<Button type="button" variant="secondary" inline onclick={() => (picked = null)}>
					Quitar
				</Button>
			</div>
		{:else if candidates.length}
			<ul class="candidates">
				{#each candidates as candidate (candidate.id)}
					<li>
						<button
							type="button"
							class="candidate"
							disabled={candidate.isEmployee}
							onclick={() => pick(candidate)}
						>
							<span class="candidate__name">{candidate.fullName}</span>
							<span class="meta">{formatPhone(candidate.phone)}</span>
							{#if candidate.isEmployee}
								<Badge tone="info">Empleado</Badge>
							{/if}
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	<EmployeeForm
		id="employee"
		{form}
		submit={closeConfirm}
		contactId={picked?.id ?? null}
		bind:fullName
		bind:documentId
		bind:phone
		bind:whatsapp
	>
		{#snippet extra(errorOf)}
			<Field
				label="Fecha de ingreso"
				id="start"
				hint="Abre el primer período de trabajo."
				error={errorOf('start')}
			>
				<Input
					id="start"
					name="start"
					type="date"
					value={value('start') || data.today}
					aria-invalid={undefined !== errorOf('start')}
					required
				/>
			</Field>
			<Field label="Nota (opcional)" id="note" hint="La ve todo el equipo, nunca el cliente.">
				<Textarea
					id="note"
					name="note"
					placeholder="Ej. Pide permiso los viernes en la tarde"
					value={value('note')}
				/>
			</Field>
		{/snippet}
	</EmployeeForm>

	<div class="screen__action">
		<Button href={resolve('/(app)/personal')} variant="secondary">Cancelar</Button>
		<Button type="button" onclick={confirmCreate}>Crear empleado</Button>
	</div>

	<Modal bind:open={confirmOpen} title="¿Está seguro?">
		{#snippet body()}Un empleado puede <em>desvincularse</em>, pero no borrarse.{/snippet}
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (confirmOpen = false)}>
				Cancelar
			</Button>
			<Button type="submit" form="employee">Crear empleado</Button>
		{/snippet}
	</Modal>
</Screen>

<style>
	.lookup {
		margin-bottom: var(--space-8);
	}

	.search {
		position: relative;
		display: block;
	}

	.search > :global(.icon) {
		position: absolute;
		top: 50%;
		left: var(--input-icon-inset);
		z-index: 1;
		color: var(--text-disabled);
		pointer-events: none;
		translate: 0 -50%;
	}

	.search :global(.input) {
		padding-left: var(--input-icon-pad);
	}

	.picked {
		display: flex;
		gap: var(--space-4);
		align-items: center;
		justify-content: space-between;
		margin-top: var(--space-5);
	}

	.candidates {
		padding: 0;
		margin: var(--space-5) 0 0;
		list-style: none;
		border-top: var(--border-w) solid var(--border-default);
	}

	.candidate {
		box-sizing: border-box;
		display: flex;
		gap: var(--space-4);
		align-items: center;
		width: 100%;
		min-height: var(--tap-min);
		padding: var(--space-4) 0;
		font: inherit;
		color: var(--text-body);
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;
		border-bottom: var(--border-w) solid var(--border-default);
	}

	.candidate:disabled {
		color: var(--text-disabled);
		cursor: default;
	}

	.candidate__name {
		flex: 1;
		min-width: 0;
		font-weight: var(--weight-semibold);
	}
</style>
