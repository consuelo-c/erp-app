<script lang="ts">
	import Textarea from '#lib/components/Textarea.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import Choice from '#lib/components/Choice.svelte';
	import Field from '#lib/components/Field.svelte';
	import HelpCallout from '#lib/components/HelpCallout.svelte';
	import Input from '#lib/components/Input.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Select from '#lib/components/Select.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import { createFormErrors, provideFormErrors } from '#lib/form-errors.svelte.ts';
	import { formatInteger, formatPesos } from '#lib/format.ts';
	import { CATEGORY_LABELS } from '#lib/labels.ts';
	import type { Product, VariantGroup } from '#lib/server/services/products.ts';

	type Submitted = {
		message: string;
		errors: Record<string, string>;
		values: Record<string, unknown>;
	};

	interface Props {
		product: Product | null;
		groups: VariantGroup[];
		form: Submitted | null | undefined;
		action?: string;
	}

	let { product, groups, form, action }: Props = $props();

	const NEW_GROUP = '__nuevo';

	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const errorOf = errors.of;

	function compose(group: string, variant: string): string {
		return '' === group || '' === variant.trim() ? '' : `${group} — ${variant.trim()}`;
	}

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

<form id="product" class="form-stack" method="POST" novalidate {action}>
	<FormBanner message={errors.banner} />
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
		<Textarea
			id="description"
			name="description"
			placeholder="Ej. Algodón, para mesa redonda de 10 puestos"
			value={fields.description}
		/>
	</Field>
	<Field
		label="Página en consueloc.com (opcional)"
		id="website_url"
		hint={product?.websiteUrl ? pageHint : undefined}
		error={errorOf('website_url')}
	>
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
		<Field label="Cantidad total" id="total_quantity" error={errorOf('total_quantity')}>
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
		<div class="field-with-help">
			<Field
				label="Costo de reposición (opcional)"
				id="replacement_cost"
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
			<HelpCallout label="Costo de reposición">
				Lo que cuesta reponer una unidad perdida o irrecuperable. Valora las «Pérdidas» del reporte
				de pérdidas y ganancias.
			</HelpCallout>
		</div>
	</div>
	<Choice
		legend="Estado"
		hint="Los productos no se eliminan. Un producto inactivo no se ofrece en pedidos nuevos."
	>
		<Chip type="radio" name="active" value="on" label="Activo" checked={fields.isActive} />
		<Chip type="radio" name="active" value="off" label="Inactivo" checked={!fields.isActive} />
	</Choice>
	{#if null === product}
		<Field label="Nota (opcional)" id="note" hint="La ve todo el equipo, nunca el cliente.">
			<Textarea
				id="note"
				name="note"
				placeholder="Ej. Tres sillas del lote vienen despicadas"
				value={fields.note}
			/>
		</Field>
	{/if}
</form>

{#snippet pageHint()}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- an external page -->
	<a href={product?.websiteUrl} target="_blank" rel="noopener">Abrir página</a>
{/snippet}

<style>
	.field-with-help {
		display: flex;
		flex: 1;
		gap: var(--space-3);
		align-items: flex-end;
		min-width: 0;
	}

	.field-with-help :global(.icon-btn) {
		margin-bottom: 0;
	}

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
</style>
