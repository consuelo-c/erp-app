<script lang="ts">
	import ActionMenu from '#lib/components/ActionMenu.svelte';
	import Button from '#lib/components/Button.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import NoteThread from '../../NoteThread.svelte';
	import ContactForm from '../ContactForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let isAddNoteOpen = $state(false);
	const saveResult = $derived(form && 'values' in form && form.values ? form : null);
</script>

<svelte:head>
	<title>{data.contact.fullName} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title={data.contact.fullName} backHref={data.volver}>
			{#snippet actions()}
				<ActionMenu
					actions={[
						{
							label: 'Agregar nota',
							icon: 'sticky-note',
							group: 'notes',
							onclick: () => (isAddNoteOpen = true)
						}
					]}
				/>
			{/snippet}
		</ScreenHeader>
	{/snippet}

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
		<Button href={data.volver} variant="secondary">Cancelar</Button>
		<Button type="submit" form="contact">Guardar cambios</Button>
	</div>
</Screen>
