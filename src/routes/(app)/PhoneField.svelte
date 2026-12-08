<script lang="ts">
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import { formatPhone, normalizePhone } from '$lib/phone';
	import type { ContactMatch } from '$lib/server/services/contacts';
	import ContactMatches, { findSimilar } from './ContactMatches.svelte';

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
		formats?: boolean;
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
		formats = true,
		autocomplete,
		checksSimilar = true,
		matches = $bindable([]),
		ontype
	}: Props = $props();

	async function tidyAndCheck() {
		const phone = normalizePhone(value);
		if (null === phone) {
			matches = [];
			return;
		}
		if (formats) {
			value = formatPhone(phone);
		}
		const typed = value;
		const found = checksSimilar ? await findSimilar('telefono', phone) : [];
		// Typed again while asking: that answer is stale.
		if (typed === value) {
			matches = found;
		}
	}
</script>

<Field {label} {id} hint={checksSimilar && 0 < matches.length ? warning : hint} {error}>
	<Input
		{id}
		{name}
		type="tel"
		inputmode="tel"
		bind:value
		{placeholder}
		{autocomplete}
		aria-invalid={undefined !== error}
		onblur={tidyAndCheck}
		oninput={() => {
			matches = [];
			ontype?.();
		}}
	/>
</Field>

{#snippet warning()}
	<ContactMatches heading="Este teléfono ya lo tiene:" {matches} />
{/snippet}
