<script lang="ts">
	import type { ContactMatch } from '$lib/server/services/contacts';
	import ContactField from './ContactField.svelte';

	// A contact's «Nombre» on the contact form, and «Cliente nuevo»'s on the order and quote forms.
	// Once left, it warns when other contacts have a similar name; typing again clears the warning.
	interface Props {
		value: string;
		id?: string;
		/** What it posts as; none when the form posts its own payload. */
		name?: string;
		label?: string;
		placeholder?: string;
		error?: string;
		required?: boolean;
		/** Off on an edit screen, or while a picked contact's name shows: only a new one is checked. */
		checksSimilar?: boolean;
		/** The contacts the warning lists. */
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
