<script lang="ts">
	import ActionMenu from '$lib/components/ActionMenu.svelte';
	import Button from '$lib/components/Button.svelte';
	import Screen from '$lib/components/Screen.svelte';
	import ScreenHeader from '$lib/components/ScreenHeader.svelte';
	import { resolve } from '$app/paths';
	import NoteThread from '../../NoteThread.svelte';
	import ProductForm from '../ProductForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let isAddNoteOpen = $state(false);
	// Only a refused save fills the product form back in; a nota's dialog answers on its own.
	const saveResult = $derived(form && 'values' in form && form.values ? form : null);
</script>

<svelte:head>
	<title>{data.product.name} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<!-- Back where it's listed: its group's variants, or the list. -->
		<ScreenHeader title="Editar producto" backHref={resolve('/productos')}>
			{#snippet actions()}
				<ActionMenu
					actions={[
						{ label: 'Agregar nota', icon: 'sticky-note', onclick: () => (isAddNoteOpen = true) }
					]}
				/>
			{/snippet}
		</ScreenHeader>
	{/snippet}

	<ProductForm product={data.product} groups={data.groups} form={saveResult} action="?/guardar" />

	<NoteThread
		notes={data.product.notes}
		bind:isAddOpen={isAddNoteOpen}
		addMessage={form && 'addNoteMessage' in form ? form.addNoteMessage : undefined}
		changeMessage={form && 'changeNoteMessage' in form ? form.changeNoteMessage : undefined}
	/>

	<div class="screen__action">
		<Button type="submit" form="product">Guardar cambios</Button>
	</div>
</Screen>
