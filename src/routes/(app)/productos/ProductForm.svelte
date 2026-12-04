<script lang="ts">
	import { resolve } from '$app/paths';
	import Chip from '$lib/components/Chip.svelte';
	import Choice from '$lib/components/Choice.svelte';
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Select from '$lib/components/Select.svelte';
	import UnsavedChangesGuard from '$lib/components/UnsavedChangesGuard.svelte';
	import { formatInteger, formatPesos } from '$lib/format';
	import { CATEGORY_LABELS } from '$lib/labels';
	import type { Product, VariantGroup } from '$lib/server/services/products';

	// A failed save: its banner, each marked field's message, what was typed.
	type Submitted = {
		message: string;
		errors: Record<string, string>;
		values: Record<string, unknown>;
	};

	interface Props {
		/** Null for a new product. */
		product: Product | null;
		groups: VariantGroup[];
		form: Submitted | null | undefined;
		/** The screen's action it posts to, when the screen has more than one. */
		action?: string;
	}

	let { product, groups, form, action }: Props = $props();

	// The picker's last option. While it's picked the picker posts nothing: the typed name does.
	const NEW_GROUP = '__nuevo';

	const errorOf = (name: string): string | undefined => form?.errors[name];

	function compose(group: string, variant: string): string {
		return '' === group || '' === variant.trim() ? '' : `${group} — ${variant.trim()}`;
	}

	// A product's saved fields, named as the form posts them. A new one starts active.
	function savedFields(saved: Product | null): Record<string, unknown> {
		if (null === saved) {
			return { active: 'on' };
		}
		return {
			name: saved.name,
			category: saved.category,
			variant_group: saved.variantGroup,
			variant_name: saved.variantName,
			description: saved.description,
			website_url: saved.websiteUrl,
			rental_price: formatPesos(saved.rentalPrice),
			replacement_cost: null === saved.replacementCost ? '' : formatPesos(saved.replacementCost),
			active: saved.isActive ? 'on' : 'off'
		};
	}

	// Read once: a save, failed or not, loads the page again. A failed one brings back what was typed.
	function readFields() {
		const posted = form?.values ?? savedFields(product);
		const text = (name: string) => String(posted[name] ?? '');
		const isNewGroup = undefined !== posted.new_variant_group;
		const fields = {
			name: text('name'),
			category: text('category'),
			group: isNewGroup ? NEW_GROUP : text('variant_group'),
			newGroup: text('new_variant_group'),
			variant: text('variant_name'),
			description: text('description'),
			websiteUrl: text('website_url'),
			rentalPrice: text('rental_price'),
			totalQuantity: text('total_quantity'),
			replacementCost: text('replacement_cost'),
			note: text('note'),
			isActive: 'on' === posted.active
		};
		const composed = compose(isNewGroup ? fields.newGroup.trim() : fields.group, fields.variant);
		// Nombre follows the group and the variant until it's typed by hand.
		return { ...fields, isNameTyped: '' !== fields.name && composed !== fields.name };
	}

	const fields = readFields();
	let name = $state(fields.name);
	let category = $state(fields.category);
	let group = $state(fields.group);
	let newGroup = $state(fields.newGroup);
	let variant = $state(fields.variant);
	let isNameTyped = $state(fields.isNameTyped);

	const groupName = $derived(NEW_GROUP === group ? newGroup.trim() : group);

	function fillName() {
		const composed = compose(groupName, variant);
		if (!isNameTyped && '' !== composed) {
			name = composed;
		}
	}

	// An existing group brings its category; Categoría stays editable.
	function pickGroup(picked: string) {
		group = picked;
		const existing = groups.find((candidate) => picked === candidate.name);
		if (existing) {
			category = existing.category;
		}
		fillName();
	}
</script>

<UnsavedChangesGuard form="product" />

<!-- The submit button sits in the screen's action bar and reaches this form through its `form` attribute. -->
<form id="product" class="form-stack" method="POST" {action}>
	<Field
		label="Nombre"
		id="name"
		hint={'' !== group && !isNameTyped
			? 'Se llena con el grupo y la variante. Puedes cambiarlo.'
			: undefined}
		error={errorOf('name')}
	>
		<Input
			id="name"
			name="name"
			bind:value={
				() => name,
				(typed) => {
					name = typed;
					isNameTyped = '' !== typed && typed !== compose(groupName, variant);
				}
			}
			placeholder="Ej. Silla Tiffany dorada"
			aria-invalid={undefined !== errorOf('name')}
			required
		/>
	</Field>
	<Field label="Categoría" id="category" error={errorOf('category')}>
		<Select
			id="category"
			name="category"
			bind:value={category}
			aria-invalid={undefined !== errorOf('category')}
			required
		>
			<option value="" disabled>Elige una categoría</option>
			{#each Object.entries(CATEGORY_LABELS) as [key, label] (key)}
				<option value={key}>{label}</option>
			{/each}
		</Select>
	</Field>
	<Field
		label="Grupo de variantes (opcional)"
		id="variant_group"
		hint={'' === group
			? 'Para colores o tamaños del mismo producto. Cada variante lleva su precio y su inventario.'
			: undefined}
		error={errorOf('variant_group')}
	>
		<Select
			id="variant_group"
			name={NEW_GROUP === group ? undefined : 'variant_group'}
			bind:value={() => group, pickGroup}
			aria-invalid={undefined !== errorOf('variant_group')}
		>
			<option value="">Sin grupo</option>
			{#each groups as { name: groupOption } (groupOption)}
				<option value={groupOption}>{groupOption}</option>
			{/each}
			<option value={NEW_GROUP}>Nuevo grupo</option>
		</Select>
	</Field>
	{#if NEW_GROUP === group}
		<Field
			label="Nombre del grupo nuevo"
			id="new_variant_group"
			error={errorOf('new_variant_group')}
		>
			<Input
				id="new_variant_group"
				name="new_variant_group"
				bind:value={
					() => newGroup,
					(typed) => {
						newGroup = typed;
						fillName();
					}
				}
				placeholder="Ej. Mantel redondo 2.40 m"
				aria-invalid={undefined !== errorOf('new_variant_group')}
				required
			/>
		</Field>
	{/if}
	{#if '' !== group}
		<Field label="Variante" id="variant_name" error={errorOf('variant_name')}>
			<Input
				id="variant_name"
				name="variant_name"
				bind:value={
					() => variant,
					(typed) => {
						variant = typed;
						fillName();
					}
				}
				placeholder="Ej. Dorado"
				aria-invalid={undefined !== errorOf('variant_name')}
				required
			/>
		</Field>
	{/if}
	<Field label="Descripción (opcional)" id="description">
		<textarea
			id="description"
			name="description"
			rows="2"
			placeholder="Ej. Algodón, para mesa redonda de 10 puestos"
			value={fields.description}></textarea>
	</Field>
	<!-- The saved address, not the one being typed, is the one «Abrir página» opens. -->
	<Field
		label="Página en consueloc.com (opcional)"
		id="website_url"
		hint={product?.websiteUrl ? pageHint : undefined}
		error={errorOf('website_url')}
	>
		<!-- Not type="url": the browser would refuse an address typed without https://, which the save adds. -->
		<Input
			id="website_url"
			name="website_url"
			inputmode="url"
			autocapitalize="off"
			spellcheck="false"
			value={fields.websiteUrl}
			placeholder="Ej. https://consueloc.com/producto/mantel-dorado/"
			aria-invalid={undefined !== errorOf('website_url')}
		/>
	</Field>
	<div class="field-row">
		<Field label="Precio por día" id="rental_price" error={errorOf('rental_price')}>
			<Input
				id="rental_price"
				name="rental_price"
				inputmode="numeric"
				value={fields.rentalPrice}
				placeholder="Ej. $2.500"
				aria-invalid={undefined !== errorOf('rental_price')}
				required
			/>
		</Field>
		<!-- Typed only on creation; afterwards incidents and counts change it, so it posts nothing. -->
		<Field
			label="Cantidad total"
			id="total_quantity"
			hint={null === product ? undefined : countHint}
			error={errorOf('total_quantity')}
		>
			{#if null === product}
				<Input
					id="total_quantity"
					name="total_quantity"
					inputmode="numeric"
					value={fields.totalQuantity}
					placeholder="Ej. 120"
					aria-invalid={undefined !== errorOf('total_quantity')}
					required
				/>
			{:else}
				<Input id="total_quantity" value={formatInteger(product.totalQuantity)} readonly />
			{/if}
		</Field>
		<Field
			label="Costo de reposición (opcional)"
			id="replacement_cost"
			hint="Lo que cuesta reponer una unidad perdida o irrecuperable. Valora las «Pérdidas» del reporte de pérdidas y ganancias."
			error={errorOf('replacement_cost')}
		>
			<Input
				id="replacement_cost"
				name="replacement_cost"
				inputmode="numeric"
				value={fields.replacementCost}
				placeholder="Ej. $95.000"
				aria-invalid={undefined !== errorOf('replacement_cost')}
			/>
		</Field>
	</div>
	<Choice
		legend="Estado"
		hint="Los productos no se eliminan. Un producto inactivo no se ofrece en pedidos nuevos."
	>
		<Chip type="radio" name="active" value="on" label="Activo" checked={fields.isActive} />
		<Chip type="radio" name="active" value="off" label="Inactivo" checked={!fields.isActive} />
	</Choice>
	<!-- Only on a new product: its first nota. Later ones go in through «Agregar nota». -->
	{#if null === product}
		<Field label="Nota (opcional)" id="note" hint="La ve todo el equipo, nunca el cliente.">
			<textarea
				id="note"
				name="note"
				rows="3"
				placeholder="Ej. Tres sillas del lote vienen despicadas"
				value={fields.note}></textarea>
		</Field>
	{/if}

	{#if form}
		<Notice tone="error">{form.message}</Notice>
	{/if}
</form>

{#snippet pageHint()}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- an external page -->
	<a href={product?.websiteUrl} target="_blank" rel="noopener">Abrir página</a>
{/snippet}

{#snippet countHint()}
	<a href={resolve('/inventario')}>Nuevo conteo para actualizar</a>
{/snippet}

<style>
	/* Stacked on a narrow screen, one row on a wide one. */
	.field-row {
		display: flex;
		flex-direction: column;
		gap: var(--control-gap);
	}

	@container (width >= 1024px) {
		.field-row {
			flex-direction: row;
		}
	}

	textarea {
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

	textarea:focus-visible {
		border-color: var(--border-strong);
	}
</style>
