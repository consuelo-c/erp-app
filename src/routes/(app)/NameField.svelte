<script lang="ts">
	import type { ContactMatch } from '#lib/server/services/contacts.ts';
	import ContactField from './ContactField.svelte';

	interface Props {
		value: string;
		id?: string;
		name?: string;
		label?: string;
		placeholder?: string;
		error?: string;
		required?: boolean;
		checksSimilar?: boolean;
		matches?: ContactMatch[];
		ontype?: () => void;
	}

	let {
		value = $bindable(),
		id = 'full_name',
		name,
		label = 'Nombre',
		placeholder = 'Ej. Luz Marina Restrepo',
		error,
		required = false,
		checksSimilar = true,
		matches = $bindable([]),
		ontype
	}: Props = $props();
</script>

<ContactField
	bind:value
	bind:matches
	{id}
	{name}
	{label}
	{placeholder}
	{error}
	{required}
	{checksSimilar}
	{ontype}
	by="nombre"
	heading="Ya hay contactos con un nombre parecido:"
/>
