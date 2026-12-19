<script lang="ts">
	import { formatPhone, normalizePhone } from '#lib/phone.ts';
	import type { ContactMatch } from '#lib/server/services/contacts.ts';
	import ContactField from './ContactField.svelte';

	interface Props {
		value: string;
		id?: string;
		name?: string;
		label?: string;
		error?: string;
		hint?: string;
		placeholder?: string;
		isFormattedOnLeave?: boolean;
		autocomplete?: 'off';
		checksSimilar?: boolean;
		matches?: ContactMatch[];
		ontype?: () => void;
	}

	let {
		value = $bindable(),
		id = 'phone',
		name,
		label = 'Teléfono',
		error,
		hint,
		placeholder = 'Ej. 310 442 8890',
		isFormattedOnLeave = true,
		autocomplete,
		checksSimilar = true,
		matches = $bindable([]),
		ontype
	}: Props = $props();

	function tidy(): string | null {
		const phone = normalizePhone(value);
		if (null !== phone && isFormattedOnLeave) {
			value = formatPhone(phone);
		}
		return phone;
	}
</script>

<ContactField
	bind:value
	bind:matches
	{id}
	{name}
	type="tel"
	inputmode="tel"
	{label}
	{error}
	{hint}
	{placeholder}
	{autocomplete}
	{checksSimilar}
	{ontype}
	query={tidy}
	by="telefono"
	heading="Este teléfono ya lo tiene:"
/>
