<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import Field from '#lib/components/Field.svelte';
	import Input from '#lib/components/Input.svelte';
	import type { ContactMatch } from '#lib/server/services/contacts.ts';
	import ContactMatches, { findSimilar } from './ContactMatches.svelte';

	interface Props extends Omit<HTMLInputAttributes, 'value' | 'id'> {
		value: string;
		id: string;
		label: string;
		error?: string;
		hint?: string;
		by: 'nombre' | 'telefono';
		heading: string;
		checksSimilar: boolean;
		matches: ContactMatch[];
		query?: () => string | null;
		ontype?: () => void;
	}

	let {
		value = $bindable(),
		id,
		label,
		error,
		hint,
		by,
		heading,
		checksSimilar,
		matches = $bindable(),
		query,
		ontype,
		...rest
	}: Props = $props();

	async function check() {
		const asked = query ? query() : value;
		const typed = value;
		const found = checksSimilar && null !== asked ? await findSimilar(by, asked) : [];
		if (typed === value) {
			matches = found;
		}
	}
</script>

<Field {label} {id} hint={checksSimilar && 0 < matches.length ? warning : hint} {error}>
	<Input
		{id}
		{...rest}
		bind:value
		aria-invalid={undefined !== error}
		onblur={check}
		oninput={() => {
			matches = [];
			ontype?.();
		}}
	/>
</Field>

{#snippet warning()}
	<ContactMatches {heading} {matches} />
{/snippet}
