<script lang="ts">
	import { resolve } from '$app/paths';
	import ActionMenu from '$lib/components/ActionMenu.svelte';
	import Button from '$lib/components/Button.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import NoteThread from '../../NoteThread.svelte';
	import ContactForm from '../ContactForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let isAddNoteOpen = $state(false);
	// Only a refused save fills the contact form back in; a nota's dialog answers on its own.
	const saveResult = $derived(form && 'values' in form && form.values ? form : null);
</script>

<svelte:head>
	<title>{data.contact.fullName} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title={data.contact.fullName} backHref={resolve('/contactos')}>
			{#snippet actions()}
				<ActionMenu
					actions={[
						{ label: 'Agregar nota', icon: 'sticky-note', onclick: () => (isAddNoteOpen = true) }
					]}
				/>
			{/snippet}
		</ScreenHeader>
	{/snippet}

	<!-- Keyed: «Abrir contacto» moves to another contact on the same route, with a fresh form. -->
	{#key data.contact.id}
		<ContactForm
			contact={data.contact}
			canEditLockedFields={data.canEditLockedFields}
			labels={data.labels}
			form={saveResult}
			action="?/guardar"
		/>
	{/key}

	<NoteThread
		notes={data.contact.notes}
		bind:isAddOpen={isAddNoteOpen}
		addMessage={form && 'addNoteMessage' in form ? form.addNoteMessage : undefined}
		changeMessage={form && 'changeNoteMessage' in form ? form.changeNoteMessage : undefined}
	/>

	<div class="screen__action">
		<Button type="submit" form="contact">Guardar cambios</Button>
	</div>
</Screen>
