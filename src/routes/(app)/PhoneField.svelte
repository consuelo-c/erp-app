<script lang="ts">
	import { formatPhone, normalizePhone } from '$lib/phone';
	import type { ContactMatch } from '$lib/server/services/contacts';
	import ContactField from './ContactField.svelte';

	// A contact's «Teléfono» on the contact form, and «Cliente nuevo»'s on the order and quote forms.
	// A Colombian number reads «310 442 8890» once left, and it warns when other contacts have it;
	// typing again clears the warning.
	interface Props {
		value: string;
		id?: string;
		/** What it posts as; none when the form posts its own payload. */
		name?: string;
		label?: string;
		error?: string;
		/** The hint when there's no warning. */
		hint?: string;
		placeholder?: string;
		/** Off where a valid phone stays as typed once left, as on the order and quote forms. */
		isFormattedOnLeave?: boolean;
		autocomplete?: 'off';
		/** Off on an edit screen, or while a picked contact's phone shows: only a new one is checked. */
		checksSimilar?: boolean;
		/** The contacts the warning lists. */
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
