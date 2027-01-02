<script lang="ts">
	import ActionMenu from '#lib/components/ActionMenu.svelte';
	import Button from '#lib/components/Button.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { formatInteger, formatPesos } from '#lib/format.ts';
	import { CATEGORY_LABELS } from '#lib/labels.ts';
	import { resolve } from '$app/paths';
	import NoteThread from '../../NoteThread.svelte';
	import ProductForm from '../ProductForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let isAddNoteOpen = $state(false);
	const saveResult = $derived(form && 'values' in form && form.values ? form : null);
</script>

<svelte:head>
	<title>{data.product.name} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader
			title={data.canEdit ? 'Editar producto' : 'Producto'}
			backHref={resolve('/(app)/productos')}
		>
			{#snippet actions()}
				{#if data.canEdit}
					<ActionMenu
						actions={[
							{
								label: 'Nuevo conteo para actualizar',
								icon: 'clipboard-list',
								group: 'edit',
								href: `${resolve('/(app)/inventario')}?producto=${data.product.id}`
							},
							{
								label: 'Agregar nota',
								icon: 'sticky-note',
								group: 'notes',
								onclick: () => (isAddNoteOpen = true)
							}
						]}
					/>
				{/if}
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if data.canEdit}
		<ProductForm product={data.product} groups={data.groups} form={saveResult} action="?/guardar" />
	{:else}
		{@const { product } = data}
		<ul class="detail-list">
			<li><span>Nombre</span><span>{product.name}</span></li>
			<li><span>Categoría</span><span>{CATEGORY_LABELS[product.category]}</span></li>
			<li><span>Variante</span><span>{product.variantName ?? '—'}</span></li>
			<li><span>Descripción</span><span>{product.description ?? '—'}</span></li>
			<li>
				<span>Página</span>
				{#if product.websiteUrl}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the product's public page is external -->
					<a class="link" href={product.websiteUrl} target="_blank" rel="noopener">
						{product.websiteUrl}
					</a>
				{:else}
					<span>—</span>
				{/if}
			</li>
			<li><span>Precio por día</span><span>{formatPesos(product.rentalPrice)}</span></li>
			<li><span>Cantidad total</span><span>{formatInteger(product.totalQuantity)}</span></li>
			<li>
				<span>Costo de reposición</span>
				<span>{null === product.replacementCost ? '—' : formatPesos(product.replacementCost)}</span>
			</li>
			<li><span>Estado</span><span>{product.isActive ? 'Activo' : 'Inactivo'}</span></li>
		</ul>
	{/if}

	<NoteThread
		notes={data.product.notes}
		bind:isAddOpen={isAddNoteOpen}
		isReadOnly={!data.canEdit}
		addMessage={form && 'addNoteMessage' in form ? form.addNoteMessage : undefined}
		changeMessage={form && 'changeNoteMessage' in form ? form.changeNoteMessage : undefined}
	/>

	{#if data.canEdit}
		<div class="screen__action">
			<Button href={resolve('/(app)/productos')} variant="outlined">Cancelar</Button>
			<Button type="submit" form="product">Guardar cambios</Button>
		</div>
	{/if}
</Screen>
