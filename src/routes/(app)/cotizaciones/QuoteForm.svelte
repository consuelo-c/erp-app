<script lang="ts">
	import Textarea from '#lib/components/Textarea.svelte';
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/Button.svelte';
	import Chip from '#lib/components/Chip.svelte';
	import Choice from '#lib/components/Choice.svelte';
	import Field from '#lib/components/Field.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import Input from '#lib/components/Input.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import { addDays, formatDayRange } from '#lib/datetime.ts';
	import { eventDateSeasonCheck } from '#lib/vacation-seasons.ts';
	import { TRANSPORTED_BY_LABELS } from '#lib/labels.ts';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import { mapsHref } from '#lib/maps.ts';
	import { parseQuantity } from '#lib/payroll.ts';
	import {
		draftFrom,
		draftTotals,
		emptyDraft,
		pickClient,
		pickNewClient,
		quotePayloadPart,
		type PickedClient,
		type PricedDraft
	} from '#lib/priced-draft.ts';
	import { describeRemovedProducts, TRANSPORTED_BY, type TransportedBy } from '#lib/quotes.ts';
	import type { Availability } from '#lib/server/services/inventory.ts';
	import type {
		QuoteDetail,
		QuoteDraft,
		QuoteDuplicate,
		QuoteFormOptions
	} from '#lib/server/services/quotes.ts';
	import NameField from '../NameField.svelte';
	import PhoneField from '../PhoneField.svelte';
	import WhatsappField from '../WhatsappField.svelte';
	import ClientSearch from '../pedidos/ClientSearch.svelte';
	import OrderLines from '../pedidos/OrderLines.svelte';
	import OrderTotals from '../pedidos/OrderTotals.svelte';
	import SeasonNotice from '../pedidos/SeasonNotice.svelte';

	interface Props {
		options: QuoteFormOptions;
		quote: QuoteDetail | null;
		copy?: QuoteDuplicate | null;
		isClientBanned?: boolean;
		cancelHref: string;
		form: { message: string; errors: Record<string, string> } | null | undefined;
	}

	let { options, quote, copy = null, isClientBanned = false, cancelHref, form }: Props = $props();

	const FORM_ID = 'quote-form';

	let isSaving = $state(false);

	type Fields = {
		draft: PricedDraft;
		eventDate: string;
		validUntil: string;
		address1: string;
		address2: string;
		transportedBy: TransportedBy;
	};

	function readFields(): Fields {
		if (null !== quote) {
			return {
				...ownFields(quote),
				draft: draftFrom(quote, isClientBanned),
				eventDate: quote.eventDate ?? '',
				validUntil: quote.validUntil
			};
		}
		if (null !== copy) {
			return {
				...ownFields(copy.draft),
				draft: draftFrom(copy.draft, isClientBanned),
				eventDate: '',
				validUntil: options.validUntil
			};
		}
		return {
			draft: emptyDraft(),
			eventDate: '',
			validUntil: options.validUntil,
			address1: '',
			address2: '',
			transportedBy: 'COMPANY'
		};
	}

	function ownFields(saved: QuoteDraft) {
		return {
			address1: saved.address1 ?? '',
			address2: saved.address2 ?? '',
			transportedBy: saved.transportedBy
		};
	}

	const fields = readFields();
	let draft = $state(fields.draft);
	let eventDate = $state(fields.eventDate);
	let validUntil = $state(fields.validUntil);
	let address1 = $state(fields.address1);
	let address2 = $state(fields.address2);
	let transportedBy = $state(fields.transportedBy);
	let note = $state('');

	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const errorOf = errors.of;

	const seasonCheck = $derived(
		eventDateSeasonCheck({
			eventDate,
			loadedEventDate: quote?.eventDate ?? '',
			seasons: options.vacationSeasons,
			canBook: options.canBookVacationSeason,
			document: 'QUOTE'
		})
	);
	const isSeasonRefused = $derived('REFUSAL' === seasonCheck?.kind);
	const eventDateError = $derived(
		errorOf('event_date') ?? (isSeasonRefused ? seasonCheck?.message : undefined)
	);
	const eventDateNotice = $derived('NOTICE' === seasonCheck?.kind ? seasonCheck.message : '');

	const isTransportPending = $derived('' === draft.transport.trim());
	const rentalDayCount = $derived(parseQuantity(draft.rentalDays) || 0);
	const totals = $derived(draftTotals(draft));

	let counted = $state<{ eventDate: string; availability: Availability[] } | null>(null);
	const availability = $derived(
		null === counted || counted.eventDate !== eventDate
			? null
			: new Map(counted.availability.map((each) => [each.productId, each.available]))
	);
	const rangeLabel = $derived(
		'' === eventDate ? '' : formatDayRange(addDays(eventDate, -1), addDays(eventDate, 1))
	);

	let availabilityTimer: ReturnType<typeof setTimeout> | undefined;
	let checkedEventDate = '';

	function refreshAvailability() {
		const typed = eventDate;
		if (typed === checkedEventDate) {
			return;
		}
		checkedEventDate = typed;
		clearTimeout(availabilityTimer);
		if ('' === typed) {
			return;
		}
		availabilityTimer = setTimeout(async () => {
			const query = String(new URLSearchParams({ evento: typed }));
			const response = await fetch(`${resolve('/(app)/cotizaciones/disponibilidad')}?${query}`);
			if (!response.ok || typed !== checkedEventDate) {
				return;
			}
			const counts: Availability[] | null = await response.json();
			counted = null === counts ? null : { eventDate: typed, availability: counts };
		}, 300);
	}

	onMount(refreshAvailability);

	const payload = $derived(
		JSON.stringify({
			...quotePayloadPart(draft),
			event_date: eventDate,
			valid_until: validUntil,
			address_1: address1,
			address_2: address2,
			transported_by: transportedBy,
			...(null === quote ? { note } : {})
		})
	);

	function apply({ draft: changed, place }: PickedClient) {
		draft = changed;
		if (place) {
			({ address1, address2 } = place);
		}
	}
</script>

<form
	id={FORM_ID}
	class="quote"
	method="POST"
	novalidate
	aria-busy={isSaving}
	oninput={refreshAvailability}
	use:enhance={withBannerScroll(() => {
		isSaving = true;
		return async ({ update }) => {
			await update({ reset: false });
			isSaving = false;
		};
	})}
>
	<FormBanner message={errors.banner} />
	<input type="hidden" name="quote" value={payload} />

	{#if copy}
		{@const id = String(copy.source.id)}
		<div class="quote__notice">
			<Notice tone="info">
				{#if 'ORDER' === copy.source.kind}
					Desde el pedido
					<a href={resolve('/(app)/pedidos/[id]', { id })}>#{id}</a>
				{:else}
					Copia de la cotización
					<a href={resolve('/(app)/cotizaciones/[id]', { id })}>#{id}</a>
				{/if}
				a los precios de hoy: el cliente, el lugar, los días, el descuento, el transporte, las notas y
				los productos con sus cantidades. La fecha del evento queda vacía y la vigencia empieza de nuevo.
			</Notice>
		</div>
	{/if}

	<div class="quote__main">
		<ClientSearch
			bind:choice={draft.choice}
			bind:picked={draft.picked}
			onpick={(candidate) => apply(pickClient(draft, candidate, { address1, address2 }))}
			onnew={() => apply(pickNewClient(draft, { address1, address2 }))}
			error={errorOf('client_id')}
		/>

		<NameField
			id="client-name"
			bind:value={draft.clientName}
			bind:matches={draft.nameMatches}
			placeholder="Ej. Postobón S.A."
			error={errorOf('client_name')}
			checksSimilar={'new' === draft.choice}
		/>

		<div class="field-row">
			<PhoneField
				bind:value={draft.phone}
				bind:matches={draft.phoneMatches}
				placeholder="310 442 8890"
				autocomplete="off"
				isFormattedOnLeave={false}
				hint={draft.phoneNote}
				error={errorOf('client_phone')}
				checksSimilar={'new' === draft.choice}
				ontype={() => (draft.phoneNote = '')}
			/>
			<WhatsappField
				label="Usuario de WhatsApp"
				bind:value={draft.whatsapp}
				exceptId={null}
				checksOwner={'new' === draft.choice}
				creating
				note={draft.whatsappNote}
				error={errorOf('client_whatsapp')}
				ontype={() => (draft.whatsappNote = '')}
			/>
		</div>

		<Field
			label="Lugar del evento (opcional)"
			id="address"
			error={errorOf('address_1')}
			hint={draft.addressNote}
		>
			<div class="address" oninput={() => (draft.addressNote = '')}>
				<div class="address__line">
					<Input
						id="address"
						placeholder="Ej. Hacienda Fizebad, km 38 vía Las Palmas"
						aria-invalid={undefined !== errorOf('address_1')}
						bind:value={address1}
					/>
					{#if address1.trim()}
						<IconButton
							icon="pin"
							size="lg"
							label="Abrir en Google Maps"
							href={mapsHref(address1)}
							target="_blank"
							rel="noopener"
						/>
					{/if}
				</div>
				<Input
					aria-label="Lugar del evento, segunda línea"
					placeholder="Ej. Salón principal (opcional)"
					bind:value={address2}
				/>
			</div>
		</Field>

		<div class="field-row">
			<Field label="Fecha del evento" id="event-date" error={eventDateError}>
				<Input
					id="event-date"
					type="date"
					required
					aria-invalid={undefined !== errorOf('event_date') || isSeasonRefused}
					bind:value={eventDate}
				/>
				{#if eventDateNotice}
					<SeasonNotice message={eventDateNotice} />
				{/if}
			</Field>
			<Field
				label="Válida hasta"
				id="valid-until"
				error={errorOf('valid_until')}
				hint={quote
					? ''
					: `Empieza en hoy más ${options.validityDays} días, la vigencia de Configuración.`}
			>
				<Input
					id="valid-until"
					type="date"
					required
					aria-invalid={undefined !== errorOf('valid_until')}
					bind:value={validUntil}
				/>
			</Field>
		</div>

		<div class="field--narrow">
			<Field label="Días cobrados" id="rental-days" error={errorOf('rental_days')}>
				<Input
					id="rental-days"
					inputmode="numeric"
					aria-invalid={undefined !== errorOf('rental_days')}
					bind:value={draft.rentalDays}
				/>
			</Field>
		</div>

		{#if copy && describeRemovedProducts(copy.removed)}
			<Notice tone="info">{describeRemovedProducts(copy.removed)}</Notice>
		{/if}

		<OrderLines
			bind:lines={draft.lines}
			products={options.products}
			{availability}
			{rangeLabel}
			datesHint="Escribe la fecha del evento para ver la disponibilidad"
			rentalDays={rentalDayCount}
			lineTotals={totals.lineTotals}
			{errorOf}
			field="quote_items"
		/>

		<Choice
			legend="Quién transporta"
			error={errorOf('transported_by')}
			hint="La empresa entrega y recoge en el evento. El cliente recoge y devuelve en la bodega."
		>
			{#each TRANSPORTED_BY as option (option)}
				<Chip
					type="radio"
					name="transported_by"
					value={option}
					label={TRANSPORTED_BY_LABELS[option]}
					checked={option === transportedBy}
					onchange={() => (transportedBy = option)}
				/>
			{/each}
		</Choice>

		<div class="quote__notes">
			<Field
				label="Observaciones para el cliente (opcional)"
				id="observations"
				hint="Las ve el cliente en su enlace y en la impresión."
			>
				<Textarea
					id="observations"
					placeholder="Ej. Precios incluyen montaje y desmontaje"
					bind:value={draft.observations}
				/>
			</Field>

			{#if null === quote}
				<Field label="Nota (opcional)" id="note" hint="La ve todo el equipo, nunca el cliente.">
					<Textarea id="note" placeholder="Ej. Pidió precio especial" bind:value={note} />
				</Field>
			{/if}
		</div>
	</div>

	<div class="quote__side">
		<OrderTotals
			bind:discountPercent={draft.discountPercent}
			discount={totals.discount}
			discountNote={draft.discountNote}
			bind:transport={draft.transport}
			total={totals.orderTotal}
			{errorOf}
			totalLabel={isTransportPending ? 'Total sin transporte' : 'Total'}
			transportPlaceholder="Por acordar"
			transportHint={isTransportPending
				? 'Vacío queda por acordar. Si no se cobra, escribe 0.'
				: 'Si lo borras, queda por acordar.'}
		/>

		<div class="screen__action quote__actions">
			<Button href={cancelHref} variant="secondary">Cancelar</Button>
			<Button type="submit" disabled={isSaving || isSeasonRefused}>Guardar cotización</Button>
		</div>
	</div>
</form>

<UnsavedChangesGuard form={FORM_ID} />

<style>
	.quote {
		display: flex;
		flex-direction: column;
		gap: var(--space-11);
	}

	.quote__main,
	.quote__side {
		display: flex;
		flex-direction: column;
		gap: var(--space-9);
		min-width: 0;
	}

	.quote__notice,
	.quote > :global([data-form-banner]) {
		margin-bottom: calc(-1 * var(--space-4));
	}

	.field-row {
		display: flex;
		gap: var(--control-gap);
	}

	.field-row > :global(*) {
		flex: 1;
		min-width: 0;
	}

	.field--narrow {
		width: 110px;
	}

	.address__line {
		display: flex;
		gap: var(--space-4);
		align-items: center;
	}

	.address__line :global(.input) {
		flex: 1;
	}

	.address {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.quote__notes {
		display: flex;
		flex-direction: column;
		gap: var(--space-9);
	}

	@container (width < 1024px) {
		.quote {
			gap: var(--space-9);
		}

		.quote__main,
		.quote__side {
			display: contents;
		}

		.quote :global(.order-totals__fields) {
			order: 2;
		}

		.quote__notes {
			order: 3;
		}

		.quote :global(.order-totals__total),
		.quote__actions {
			order: 4;
		}
	}

	@container (width >= 1024px) {
		.quote {
			display: grid;
			grid-template-columns: minmax(0, 2fr) minmax(300px, 1fr);
			column-gap: var(--space-12);
			align-items: start;
		}

		.quote__notice,
		.quote > :global([data-form-banner]) {
			grid-column: 1 / -1;
			margin-bottom: 0;
		}

		.quote__side {
			position: sticky;
			top: 0;
			max-height: 100dvh;
			padding-left: var(--space-12);
			overflow-y: auto;
			border-left: var(--border-w-hair) solid var(--border-default);
		}
	}
</style>
