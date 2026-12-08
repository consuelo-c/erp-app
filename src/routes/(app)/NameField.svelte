<script lang="ts">
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import type { ContactMatch } from '$lib/server/services/contacts';
	import ContactMatches, { findSimilar } from './ContactMatches.svelte';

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

	async function check() {
		const typed = value;
		const found = checksSimilar ? await findSimilar('nombre', typed) : [];
		// Typed again while asking: that answer is stale.
		if (typed === value) {
			matches = found;
		}
	}
</script>

<Field {label} {id} hint={checksSimilar && 0 < matches.length ? warning : undefined} {error}>
	<Input
		{id}
		{name}
		bind:value
		{placeholder}
		aria-invalid={undefined !== error}
		{required}
		onblur={check}
		oninput={() => {
			matches = [];
			ontype?.();
		}}
	/>
</Field>

{#snippet warning()}
	<ContactMatches heading="Ya hay contactos con un nombre parecido:" {matches} />
{/snippet}
