<script lang="ts">
	import { enhance } from '$app/forms';
	import Button from '#lib/components/Button.svelte';
	import ClockField from '#lib/components/ClockField.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Input from '#lib/components/Input.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import { CHECK_FIELDS } from '#lib/check-fields.ts';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { toDialTime } from '#lib/datetime.ts';
	import { formatInteger } from '#lib/format.ts';
	import { SETTING_MODULE_LABELS } from '#lib/labels.ts';
	import type { SystemSettingKey, SystemSettings } from '#lib/server/services/settings.ts';
	import { getSettingHint, getSettingInput, SETTINGS } from '#lib/settings.ts';
	import type { Snippet } from 'svelte';
	import type { SubmitFunction } from '$app/forms';

	interface Props {
		settings: Partial<SystemSettings>;
		signature?: string;
		form: {
			saved?: boolean;
			errors?: Record<string, string>;
			values?: Record<string, FormDataEntryValue>;
		} | null;
		children?: Snippet;
	}

	let { settings, signature, form, children }: Props = $props();

	const errors = createFormErrors(() =>
		form?.errors ? { message: CHECK_FIELDS, errors: form.errors } : null
	);
	provideFormErrors(errors);

	const keys = $derived(Object.keys(settings) as SystemSettingKey[]);
	const modules = $derived(
		(
			Object.entries(SETTING_MODULE_LABELS) as [keyof typeof SETTING_MODULE_LABELS, string][]
		).filter(([module]) => keys.some((key) => module === SETTINGS[key].module))
	);

	const typed = (name: string, saved: string) => String(form?.values?.[name] ?? saved);

	function format(key: SystemSettingKey, stored: string) {
		return 'number' === getSettingInput(key) ? formatInteger(Number(stored)) : stored;
	}

	function dial(key: SystemSettingKey) {
		const saved = toDialTime(settings[key] ?? '');
		return {
			hour: typed(`${key}.hour`, saved.hour),
			minute: typed(`${key}.minute`, saved.minute),
			period: typed(`${key}.period`, saved.period) as 'am' | 'pm',
			placeholder: toDialTime(SETTINGS[key].placeholder)
		};
	}

	let picked = $state<string | null>(null);
	let isCleared = $state(false);
	const preview = $derived(isCleared ? '' : (picked ?? signature ?? ''));

	function pick(event: Event & { currentTarget: HTMLInputElement }) {
		const file = event.currentTarget.files?.[0];
		isCleared = false;
		picked = file ? URL.createObjectURL(file) : null;
	}

	const keepValues: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false });
			picked = null;
			isCleared = false;
		};
	};
</script>

<UnsavedChangesGuard form="settings" />

<form
	id="settings"
	class="settings"
	method="POST"
	enctype={undefined === signature ? undefined : 'multipart/form-data'}
	novalidate
	use:enhance={withBannerScroll(keepValues)}
>
	<FormBanner message={errors.banner} />
	{#if form?.saved}
		<div class="settings__notice">
			<Notice tone="success">Configuración guardada con éxito</Notice>
		</div>
	{/if}
	{@render children?.()}

	{#each modules as [module, title] (module)}
		{#if modules.length > 1}
			<h2 class="section-title settings__group">{title}</h2>
		{/if}
		<div class="settings__fields" class:settings__fields--untitled={1 === modules.length}>
			{#each keys.filter((key) => module === SETTINGS[key].module) as key (key)}
				{@const { label, unit } = SETTINGS[key]}
				{@const input = getSettingInput(key)}
				{@const error = errors.of(key)}
				{#if 'clock' === input}
					<ClockField legend={label} prefix="{key}." {...dial(key)} {error} />
				{:else}
					<Field {label} id={key} hint={getSettingHint(key)} {error}>
						<div class="settings__value">
							<Input
								id={key}
								name={key}
								value={typed(key, format(key, settings[key] ?? ''))}
								placeholder="Ej. {format(key, SETTINGS[key].placeholder)}"
								inputmode={'number' === input ? 'numeric' : undefined}
								aria-invalid={undefined !== error}
								required={SETTINGS[key].required}
							/>
							{#if unit}
								<span class="settings__unit">{unit}</span>
							{/if}
						</div>
					</Field>
				{/if}
			{/each}
			{#if 'RECEIVABLES' === module && undefined !== signature}
				{@const error = errors.of('RECEIVABLES_SIGNATURE')}
				<Field
					label={SETTINGS.RECEIVABLES_SIGNATURE.label}
					id="signature"
					hint="PNG o SVG, de hasta 200 KB. Se imprime en la línea de la firma de cada cuenta de cobro, menos en las anuladas."
					{error}
				>
					{#if preview}
						<img class="settings__signature" src={preview} alt="Firma de la cuenta de cobro" />
					{/if}
					<input
						id="signature"
						name="signature"
						type="file"
						accept="image/png,image/svg+xml"
						aria-invalid={undefined !== error}
						onchange={pick}
					/>
				</Field>
				{#if signature && !isCleared}
					<Button
						type="button"
						variant="outlined"
						size="sm"
						inline
						onclick={() => (isCleared = true)}
					>
						Quitar firma
					</Button>
				{/if}
				{#if isCleared}
					<input type="hidden" name="clearSignature" value="true" />
				{/if}
			{/if}
		</div>
	{/each}
</form>

<div class="screen__action">
	<Button type="submit" form="settings">Guardar configuración</Button>
</div>
<p class="note settings__note">Cada cambio queda registrado con tu usuario.</p>

<style>
	.settings__notice {
		margin-block: var(--space-5);
	}

	.settings__group,
	.settings__fields--untitled {
		margin-top: var(--space-12);
	}

	.settings > :first-child {
		margin-top: 0;
	}

	.settings__fields {
		display: flex;
		flex-direction: column;
		gap: var(--field-gap);
	}

	.settings__value {
		display: flex;
		gap: var(--space-4);
		align-items: center;
	}

	.settings__signature {
		display: block;
		width: 100%;
		max-width: 320px;
		height: auto;
		margin-bottom: var(--space-4);
	}

	.settings input[type='file'][aria-invalid='true'] {
		outline: var(--border-w-strong) solid var(--message-error-fg);
		outline-offset: var(--space-1);
	}

	.settings__unit {
		flex: none;
		width: 3rem;
		color: var(--text-secondary);
	}

	@container (width >= 1024px) {
		.settings__note {
			text-align: right;
		}
	}
</style>
