<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Input from '#lib/components/Input.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import type { SubmitFunction } from '$app/forms';

	type Refused =
		| { message?: string; errors?: Record<string, string>; values?: Record<string, unknown> }
		| null
		| undefined;

	interface Props {
		id: string;
		action: string;
		label: string;
		name: string;
		today: string;
		form: Refused;
		submit: SubmitFunction;
	}

	let { id, action, label, name, today, form, submit }: Props = $props();

	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
</script>

<form {id} method="POST" {action} novalidate use:enhance={withBannerScroll(submit)}>
	<FormBanner message={errors.banner} />
	<Field {label} id="{id}_date" error={errors.of(name)}>
		<Input
			id="{id}_date"
			{name}
			type="date"
			value={String(form?.values?.[name] ?? today)}
			aria-invalid={undefined !== errors.of(name)}
			required
		/>
	</Field>
</form>
