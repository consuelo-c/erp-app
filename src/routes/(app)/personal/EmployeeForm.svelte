<script lang="ts">
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import Input from '#lib/components/Input.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { formatIdNumber, formatPesos } from '#lib/format.ts';
	import { formatPhone } from '#lib/phone.ts';
	import type { Employee } from '#lib/server/services/employees.ts';
	import { formatWhatsapp } from '#lib/whatsapp.ts';
	import WhatsappField from '../WhatsappField.svelte';
	import type { SubmitFunction } from '@sveltejs/kit';
	import type { Snippet } from 'svelte';

	type Submitted = {
		message?: string;
		saved?: boolean;
		errors?: Record<string, string>;
		values?: Record<string, unknown>;
	};

	interface Props {
		id: string;
		action?: string;
		employee?: Employee | null;
		form: Submitted | null | undefined;
		submit?: SubmitFunction;
		element?: HTMLFormElement;
		contactId?: number | null;
		fullName?: string;
		documentId?: string;
		phone?: string;
		whatsapp?: string;
		extra?: Snippet<[(name: string) => string | undefined]>;
	}

	let {
		id,
		action,
		employee = null,
		form,
		submit,
		element = $bindable(),
		contactId = null,
		fullName = $bindable(value('full_name', employee?.fullName)),
		documentId = $bindable(
			value('document_id', employee ? formatIdNumber(employee.idNumber) : null)
		),
		phone = $bindable(value('phone', employee ? formatPhone(employee.phone) : null)),
		whatsapp = $bindable(
			value('whatsapp', employee?.whatsapp ? formatWhatsapp(employee.whatsapp) : null)
		),
		extra
	}: Props = $props();

	function value(name: string, saved: string | null | undefined): string {
		return String(form?.values?.[name] ?? saved ?? '');
	}
	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const errorOf = errors.of;
</script>

<form
	{id}
	class="form-stack"
	method="POST"
	{action}
	novalidate
	use:enhance={withBannerScroll(submit)}
	bind:this={element}
>
	<FormBanner message={errors.banner} />
	{#if form?.saved && !form.message}
		<Notice tone="success">Datos guardados con éxito</Notice>
	{/if}
	{#if null === employee}
		<input type="hidden" name="contact_id" value={contactId ?? ''} />
	{/if}
	<Field label="Nombre completo" id="full_name" error={errorOf('full_name')}>
		<Input
			id="full_name"
			name="full_name"
			bind:value={fullName}
			placeholder="Nombre y apellidos"
			aria-invalid={undefined !== errorOf('full_name')}
			required
		/>
	</Field>
	<Field label="Cédula" id="document_id" error={errorOf('document_id')}>
		<Input
			id="document_id"
			name="document_id"
			bind:value={documentId}
			placeholder="Número de cédula"
			inputmode="numeric"
			aria-invalid={undefined !== errorOf('document_id')}
			required
		/>
	</Field>
	<Field label="Teléfono (opcional)" id="phone" error={errorOf('phone')}>
		<Input
			id="phone"
			name="phone"
			type="tel"
			inputmode="tel"
			bind:value={phone}
			placeholder="Ej. 310 442 8890"
			aria-invalid={undefined !== errorOf('phone')}
		/>
	</Field>
	<WhatsappField
		bind:value={whatsapp}
		exceptId={employee?.contactId ?? contactId}
		error={errorOf('whatsapp')}
	/>
	<Field label="Salario mensual" id="monthly_salary" error={errorOf('monthly_salary')}>
		<Input
			id="monthly_salary"
			name="monthly_salary"
			value={value('monthly_salary', employee ? formatPesos(employee.monthlySalary) : null)}
			placeholder="$0"
			inputmode="numeric"
			aria-invalid={undefined !== errorOf('monthly_salary')}
			required
		/>
	</Field>
	<Field label="Cargo" id="position" error={errorOf('position')}>
		<Input
			id="position"
			name="position"
			value={value('position', employee?.position)}
			placeholder="Ej. Bodega"
			aria-invalid={undefined !== errorOf('position')}
			required
		/>
	</Field>
	<Field
		label="Cuenta para nómina"
		id="salary_bank_account"
		hint="Adonde se transfiere la nómina."
		error={errorOf('salary_bank_account')}
	>
		<Input
			id="salary_bank_account"
			name="salary_bank_account"
			value={value('salary_bank_account', employee?.salaryBankAccount)}
			placeholder="Ej. Bancolombia ahorros 123-456789-01"
		/>
	</Field>
	{@render extra?.(errorOf)}
</form>
