<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Button from '$lib/components/Button.svelte';
	import ClockField from '$lib/components/ClockField.svelte';
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Select from '$lib/components/Select.svelte';
	import UnsavedChangesGuard from '$lib/components/UnsavedChangesGuard.svelte';
	import {
		addDays,
		formatClockTime,
		formatDayRange,
		formatLongDay,
		formatShortDay,
		toDialTime,
		typedClockTime
	} from '$lib/datetime';
	import { formatPesos, formatReceiptNumber, formatSignedPesos } from '$lib/format';
	import {
		CASH_CONCEPT_LABELS,
		DELIVERY_METHOD_LABELS,
		PAYMENT_METHOD_LABELS,
		RETURN_METHOD_LABELS
	} from '$lib/labels';
	import {
		clientLockedMessage,
		findEventDateWarnings,
		followEventDate,
		rentedLines
	} from '$lib/orders';
	import { describeConversionGaps, type OrderMethods } from '$lib/quotes';
	import { parsePesos, parseQuantity } from '$lib/payroll';
	import { formatPhone } from '$lib/phone';
	import {
		draftFrom,
		draftTotals,
		emptyDraft,
		orderPayloadPart,
		pickClient,
		pickNewClient,
		whatsappOf,
		type PickedClient,
		type PricedDraft
	} from '$lib/priced-draft';
	import { formatNameAndReach } from '$lib/whatsapp';
	import type {
		DeliveryMethod,
		OrderDetail,
		OrderFormOptions,
		OrderSchedule,
		ReturnMethod,
		Billing,
		Shortage
	} from '$lib/server/services/orders';
	import type { QuoteConversion } from '$lib/server/services/quotes';
	import NameField from '../NameField.svelte';
	import PhoneField from '../PhoneField.svelte';
	import WhatsappField from '../WhatsappField.svelte';
	import ClientSearch from './ClientSearch.svelte';
	import OrderLines from './OrderLines.svelte';
	import OrderTotals from './OrderTotals.svelte';

	// One screen, top to bottom, no wizard: the salesperson fills it in while the client talks.
	// Everything is typed into local state and posted as one JSON field; the server validates it
	// and works the totals out again. Availability, holidays and clashes only warn.
	interface Props {
		options: OrderFormOptions;
		/** Null for a new order. */
		order: OrderDetail | null;
		/** The delivered order a new extension comes from. */
		original?: OrderDetail | null;
		/** «Convertir en pedido»: the quote a new order comes from. */
		conversion?: QuoteConversion | null;
		/** A billed order's cuenta de cobro: a warning above «Guardar», and «Cliente» locked when it bills others. */
		billing?: Billing | null;
		/** The saved order's client, or the original's, carries Vetado: «Cliente» warns. */
		isClientBanned?: boolean;
		/** A refused save: its message and each field's, or what's short for a new order's dates. */
		form:
			| { message: string; errors: Record<string, string>; shortages?: Shortage[] }
			| null
			| undefined;
	}

	let {
		options,
		order,
		original = null,
		conversion = null,
		billing = null,
		isClientBanned = false,
		form
	}: Props = $props();

	// While the save is on its way, so the button doesn't post it twice.
	let isSaving = $state(false);

	// A new order's save that found something short: it asks once, and never blocks.
	let isShortageOpen = $state(false);

	const FORM_ID = 'order-form';
	const EMPTY_TIME = { hour: '', minute: '', period: '' as const };

	// The company's warehouse: where the client picks up or brings back.
	const warehouse = $derived({
		address1: options.company.address,
		address2: `Bodega ${options.company.name}`
	});

	type Trip = { carrierId: string; address1: string; address2: string };

	type DialTime = { hour: string; minute: string; period: 'am' | 'pm' | '' };

	function dialOf(time: string | null): DialTime {
		return null === time ? { ...EMPTY_TIME } : toDialTime(time);
	}

	function tripOf(
		trip: Pick<OrderDetail['delivery'], 'carrier' | 'address_1' | 'address_2'>
	): Trip {
		return {
			carrierId: null === trip.carrier ? '' : String(trip.carrier.id),
			address1: trip.address_1,
			address2: trip.address_2 ?? ''
		};
	}

	function pesosOf(amount: number): string {
		return 0 === amount ? '' : formatPesos(amount);
	}

	// What only an order has, beside the shared draft.
	type Fields = {
		draft: PricedDraft;
		eventDate: string;
		deliveryDate: string;
		pickupDate: string;
		isDeliveryDateTyped: boolean;
		isPickupDateTyped: boolean;
		deliveryTime: DialTime;
		pickupTime: DialTime;
		deliveryMethod: DeliveryMethod;
		returnMethod: ReturnMethod;
		delivery: Trip;
		pickup: Trip;
		isPickupTyped: boolean;
		deposit: string;
	};

	const EMPTY_TRIP: Trip = { carrierId: '', address1: '', address2: '' };

	// A new order starts empty, billed for one day.
	const NEW_ORDER: Fields = {
		draft: emptyDraft(),
		eventDate: '',
		deliveryDate: '',
		pickupDate: '',
		// Only a quote's new order has dates that follow the event date: the rest are typed.
		isDeliveryDateTyped: true,
		isPickupDateTyped: true,
		deliveryTime: EMPTY_TIME,
		pickupTime: EMPTY_TIME,
		deliveryMethod: 'COMPANY_DELIVERY',
		returnMethod: 'COMPANY_PICKUP',
		delivery: EMPTY_TRIP,
		pickup: EMPTY_TRIP,
		isPickupTyped: false,
		deposit: ''
	};

	// A saved order's fields as the form holds them: numbers and pesos as text, times as typed.
	function savedFields(saved: OrderDetail): Fields {
		const { delivery: trip, pickup: back } = saved;
		return {
			// A $0 transport shows blank, as the server's default.
			draft: {
				...draftFrom(saved, isClientBanned),
				transport: pesosOf(saved.transportCost)
			},
			eventDate: saved.eventDate,
			deliveryDate: saved.deliveryDate,
			pickupDate: saved.pickupDate,
			// Saved dates count as typed: moving the event never moves them.
			isDeliveryDateTyped: true,
			isPickupDateTyped: true,
			deliveryTime: dialOf(trip.time),
			pickupTime: dialOf(back.time),
			deliveryMethod: trip.method,
			returnMethod: back.method,
			delivery: tripOf(trip),
			pickup: tripOf(back),
			// The pickup address follows the delivery address until it's typed by hand.
			isPickupTyped: trip.address_1 !== back.address_1 || trip.address_2 !== back.address_2,
			deposit: pesosOf(saved.depositAmount)
		};
	}

	// An extension starts as its original: the client, the trips and every rented line; an other
	// product was sold, so it isn't extended. Its dates, from the day after the original's pickup, and
	// its money are its own.
	function extensionFields(from: OrderDetail): Fields {
		const saved = savedFields({ ...from, items: rentedLines(from.items) });
		const money = {
			rentalDays: '1',
			observations: '',
			discountPercent: '',
			discountNote: '',
			transport: ''
		};
		return {
			...saved,
			draft: { ...saved.draft, ...money },
			deliveryDate: addDays(from.pickupDate, 1),
			pickupDate: '',
			deposit: ''
		};
	}

	const UNTYPED_DATES = {
		deliveryDate: '',
		pickupDate: '',
		isDeliveryDateTyped: false,
		isPickupDateTyped: false
	};

	// The quote's place for both trips while the company moves the products; the client's, picking up
	// and bringing back, start at the warehouse, as choosing those methods by hand does.
	function quotedTrips(place: Trip, methods: OrderMethods) {
		if ('CLIENT_PICKUP' !== methods.deliveryMethod) {
			return { delivery: place };
		}
		const atWarehouse = { carrierId: '', ...warehouse };
		return { delivery: atWarehouse, pickup: { ...atWarehouse }, isPickupTyped: true };
	}

	// A quote's order starts with its client as the contact is today, «Lugar del evento» as both
	// addresses, its terms and lines as quoted, the trips' dates from the event's and their methods
	// from «Quién transporta». The trips' times are the salesperson's, and a «por acordar» transport
	// stays empty: «Guardar pedido» asks for it.
	function quotedFields({ quote, client, methods, holidayDates }: QuoteConversion): Fields {
		const address = {
			carrierId: '',
			address1: quote.address1 ?? '',
			address2: quote.address2 ?? ''
		};
		const eventDate = quote.eventDate ?? '';
		const asToday = {
			choice: client.id,
			picked: client,
			clientName: client.fullName,
			phone: formatPhone(client.phone),
			whatsapp: whatsappOf(client.whatsapp)
		};
		return {
			...structuredClone(NEW_ORDER),
			draft: { ...draftFrom(quote, client.isBanned), ...asToday },
			eventDate,
			...UNTYPED_DATES,
			...followEventDate(eventDate, UNTYPED_DATES, holidayDates),
			...methods,
			...quotedTrips(address, methods)
		};
	}

	const isTransportPending = $derived(null === conversion?.quote.transportCost);

	function readFields(): Fields {
		if (null !== original) {
			return extensionFields(original);
		}
		if (null !== conversion) {
			return quotedFields(conversion);
		}
		return null === order ? structuredClone(NEW_ORDER) : savedFields(order);
	}

	// Read once: a refused save keeps this state, so what was typed is still there.
	const fields = readFields();
	let draft = $state(fields.draft);
	let eventDate = $state(fields.eventDate);
	let deliveryDate = $state(fields.deliveryDate);
	let pickupDate = $state(fields.pickupDate);
	let isDeliveryDateTyped = $state(fields.isDeliveryDateTyped);
	let isPickupDateTyped = $state(fields.isPickupDateTyped);
	let deliveryTime = $state(fields.deliveryTime);
	let pickupTime = $state(fields.pickupTime);
	let deliveryMethod = $state(fields.deliveryMethod);
	let returnMethod = $state(fields.returnMethod);
	let delivery = $state(fields.delivery);
	let pickup = $state(fields.pickup);
	let isPickupTyped = $state(fields.isPickupTyped);
	let deposit = $state(fields.deposit);
	// Only a new order, an extension included, takes «Nota»: its first nota.
	let note = $state('');
	let schedule = $state<OrderSchedule | null>(null);

	const errorOf = (path: string): string | undefined => form?.errors[path];

	const pickupAddress = $derived(
		isPickupTyped ? pickup : { ...pickup, address1: delivery.address1, address2: delivery.address2 }
	);

	const rentalDayCount = $derived(parseQuantity(draft.rentalDays) || 0);
	const totals = $derived(draftTotals(draft));

	const availability = $derived(
		null === schedule
			? null
			: new Map(schedule.availability.map((each) => [each.productId, each.available]))
	);
	// An extension copies its original's event date and is delivered after it by design.
	const eventDateWarnings = $derived(
		null === original ? findEventDateWarnings({ eventDate, deliveryDate, pickupDate }) : []
	);

	function changeEventDate() {
		if (null === conversion) {
			return;
		}
		const trips = { deliveryDate, pickupDate, isDeliveryDateTyped, isPickupDateTyped };
		({ deliveryDate, pickupDate } = followEventDate(eventDate, trips, conversion.holidayDates));
	}

	const rangeLabel = $derived(
		deliveryDate && pickupDate ? formatDayRange(deliveryDate, pickupDate) : ''
	);

	function pesosOrUndefined(typed: string): number | undefined {
		return '' === typed.trim() ? undefined : parsePesos(typed);
	}

	function carrierIdOf(carrierId: string): number | null {
		return '' === carrierId ? null : Number(carrierId);
	}

	// What's posted: the order as the service takes it. «Cliente nuevo» is a null client.
	const payload = $derived(
		JSON.stringify({
			...orderPayloadPart(draft),
			event_date: eventDate,
			delivery_date: deliveryDate,
			pickup_date: pickupDate,
			delivery_attributes: {
				method: deliveryMethod,
				time: typedClockTime(deliveryTime),
				address_1: delivery.address1,
				address_2: delivery.address2,
				carrier_id: carrierIdOf(delivery.carrierId)
			},
			pickup_attributes: {
				method: returnMethod,
				time: typedClockTime(pickupTime),
				address_1: pickupAddress.address1,
				address_2: pickupAddress.address2,
				carrier_id: carrierIdOf(pickup.carrierId)
			},
			deposit_amount: pesosOrUndefined(deposit),
			...(null === order ? { note } : {})
		})
	);

	// What the trips' dates and times leave available, and what to warn about, as they change.
	const scheduleQuery = $derived.by(() => {
		const times = [
			['hora_entrega', typedClockTime(deliveryTime)],
			['hora_recogida', typedClockTime(pickupTime)]
		];
		const typedTimes = times.filter(([, time]) => null !== time && /^\d{2}:\d{2}$/.test(time));
		const edited = order ? [['pedido', String(order.id)]] : [];
		const entries = [['entrega', deliveryDate], ['recogida', pickupDate], ...typedTimes, ...edited];
		return String(new URLSearchParams(entries as [string, string][]));
	});

	let scheduleTimer: ReturnType<typeof setTimeout> | undefined;
	let checkedQuery = '';

	// Anything typed in the form asks again, but only when the dates or times changed.
	function refreshSchedule() {
		const query = scheduleQuery;
		if (query === checkedQuery) {
			return;
		}
		checkedQuery = query;
		clearTimeout(scheduleTimer);
		scheduleTimer = setTimeout(async () => {
			const response = await fetch(`${resolve('/pedidos/disponibilidad')}?${query}`);
			if (response.ok && query === checkedQuery) {
				schedule = await response.json();
			}
		}, 300);
	}

	// An order being edited already has dates: its warnings show at once.
	onMount(refreshSchedule);

	// Picking a client fills the delivery address, unless it's the warehouse's: the client picks up.
	const place = $derived(
		'CLIENT_PICKUP' === deliveryMethod
			? null
			: { address1: delivery.address1, address2: delivery.address2 }
	);

	function apply({ draft: changed, place: filled }: PickedClient) {
		draft = changed;
		if (filled) {
			delivery.address1 = filled.address1;
			delivery.address2 = filled.address2;
		}
	}

	// A client picking up at the warehouse: the delivery address is the company's, still editable.
	function changeDeliveryMethod() {
		if ('CLIENT_PICKUP' === deliveryMethod) {
			delivery.address1 = warehouse.address1;
			delivery.address2 = warehouse.address2;
		}
	}

	function changeReturnMethod() {
		if ('CLIENT_RETURN' === returnMethod) {
			pickup.address1 = warehouse.address1;
			pickup.address2 = warehouse.address2;
			isPickupTyped = true;
		}
	}

	// Typing in the pickup address keeps what it showed and stops following the delivery's.
	function typePickup(line: 'address1' | 'address2', value: string) {
		if (!isPickupTyped) {
			pickup.address1 = delivery.address1;
			pickup.address2 = delivery.address2;
			isPickupTyped = true;
		}
		pickup[line] = value;
	}

	function tripLabel(trip: 'DELIVERY' | 'PICKUP'): string {
		return 'DELIVERY' === trip ? 'entrega' : 'recogida';
	}
</script>

{#snippet carrierPicker(id: string, label: string, trip: Trip)}
	{@const saved = order ?? original}
	{@const current = 'delivery-carrier' === id ? saved?.delivery.carrier : saved?.pickup.carrier}
	<Field
		{label}
		{id}
		error={errorOf(`${'delivery-carrier' === id ? 'delivery' : 'pickup'}_attributes.carrier_id`)}
	>
		<Select {id} bind:value={trip.carrierId}>
			<option value="">Selecciona un transportador</option>
			{#each options.transporters as transporter (transporter.id)}
				<option value={String(transporter.id)}>
					{formatNameAndReach(transporter.fullName, transporter.phone, transporter.whatsapp)}
				</option>
			{/each}
			<!-- A carrier no longer listed stays on the order it was picked for. -->
			{#if current && !options.transporters.some((each) => current.id === each.id)}
				<option value={String(current.id)}>
					{formatNameAndReach(current.name, current.phone, current.whatsapp)}
				</option>
			{/if}
		</Select>
	</Field>
{/snippet}

<form
	id={FORM_ID}
	class="order"
	method="POST"
	aria-busy={isSaving}
	oninput={refreshSchedule}
	use:enhance={() => {
		isSaving = true;
		isShortageOpen = false;
		return async ({ result, update }) => {
			await update({ reset: false });
			isSaving = false;
			isShortageOpen = 'failure' === result.type && undefined !== result.data?.shortages;
		};
	}}
>
	<input type="hidden" name="order" value={payload} />

	{#if form?.message}
		<div class="order__notice"><Notice tone="error">{form.message}</Notice></div>
	{/if}

	{#if conversion}
		{@const { quote } = conversion}
		<div class="order__notice">
			<Notice tone="info">
				Desde la cotización
				<a href={resolve('/(app)/cotizaciones/[id]', { id: String(quote.id) })}>#{quote.id}</a>: el
				cliente, las líneas con sus precios, los días, {describeConversionGaps(quote)}
			</Notice>
		</div>
	{/if}

	{#if original}
		<div class="order__notice">
			<Notice tone="info">
				Sale del pedido
				<a href={resolve('/(app)/pedidos/[id]', { id: String(original.id) })}>#{original.id}</a>
				(Entregado): las líneas, con sus precios, el cliente, las direcciones y los métodos. Se guarda
				como Entregado.
			</Notice>
		</div>
	{/if}

	<div class="order__main">
		<ClientSearch
			bind:choice={draft.choice}
			bind:picked={draft.picked}
			onpick={(candidate) => apply(pickClient(draft, candidate, place))}
			onnew={() => apply(pickNewClient(draft, place))}
			lockedNote={billing?.hasOtherOrders ? clientLockedMessage(billing.receivableId) : ''}
			error={errorOf('client_id')}
		/>

		<div class="field-row field-row--stack">
			<!-- Only «Cliente nuevo» warns of similar contacts: a picked one would find itself. -->
			<NameField
				id="client-name"
				bind:value={draft.clientName}
				bind:matches={draft.nameMatches}
				error={errorOf('client_name')}
				checksSimilar={'new' === draft.choice}
			/>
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

		<section class="section">
			<h2 class="section-title">Información del evento</h2>
			<div class="field-row">
				<Field label="Fecha del evento" id="event-date" error={errorOf('event_date')}>
					<Input
						id="event-date"
						type="date"
						aria-invalid={undefined !== errorOf('event_date')}
						bind:value={eventDate}
						oninput={changeEventDate}
					/>
				</Field>
				<Field label="Días cobrados" id="rental-days" error={errorOf('rental_days')}>
					<Input
						id="rental-days"
						inputmode="numeric"
						aria-invalid={undefined !== errorOf('rental_days')}
						bind:value={draft.rentalDays}
					/>
				</Field>
			</div>
		</section>

		<section class="section">
			<h2 class="section-title">Despacho</h2>
			<!-- Each trip keeps its when, how and where together: bodega and the driver read it as one. -->
			<div class="trips">
				<div class="trip">
					<Field
						label="↑ Entrega"
						id="delivery-date"
						error={errorOf('delivery_date')}
						hint={original ? `El día siguiente a la recogida del pedido #${original.id}.` : ''}
					>
						<Input
							id="delivery-date"
							type="date"
							disabled={null !== original}
							aria-invalid={undefined !== errorOf('delivery_date')}
							bind:value={deliveryDate}
							oninput={() => (isDeliveryDateTyped = true)}
						/>
					</Field>
					<ClockField
						legend="Hora (opcional)"
						prefix="delivery-"
						optional
						placeholder={null}
						error={errorOf('delivery_attributes.time')}
						bind:hour={deliveryTime.hour}
						bind:minute={deliveryTime.minute}
						bind:period={deliveryTime.period}
					/>
					<Field label="Método de entrega" id="delivery-method">
						<Select
							id="delivery-method"
							bind:value={deliveryMethod}
							onchange={changeDeliveryMethod}
						>
							{#each Object.entries(DELIVERY_METHOD_LABELS) as [method, label] (method)}
								<option value={method}>{label}</option>
							{/each}
						</Select>
					</Field>
					{#if 'EXTERNAL_CARRIER' === deliveryMethod}
						{@render carrierPicker('delivery-carrier', 'Transportador de la entrega', delivery)}
					{/if}
					<Field
						label="Dirección de entrega"
						id="delivery-address"
						error={errorOf('delivery_attributes.address_1')}
						hint={'CLIENT_PICKUP' === deliveryMethod
							? 'La de la empresa, porque recoge el cliente. Puedes cambiarla.'
							: draft.addressNote || '\u00a0'}
					>
						<div class="address" oninput={() => (draft.addressNote = '')}>
							<Input
								id="delivery-address"
								placeholder="Ej. Cra 43A #18-95, El Poblado"
								aria-invalid={undefined !== errorOf('delivery_attributes.address_1')}
								bind:value={delivery.address1}
							/>
							<Input
								aria-label="Dirección de entrega, segunda línea"
								placeholder="Ej. Salón Social Torre Verde, piso 2 (opcional)"
								bind:value={delivery.address2}
							/>
						</div>
					</Field>
				</div>
				<div class="trip">
					<Field label="↓ Recogida" id="pickup-date" error={errorOf('pickup_date')}>
						<Input
							id="pickup-date"
							type="date"
							aria-invalid={undefined !== errorOf('pickup_date')}
							bind:value={pickupDate}
							oninput={() => (isPickupDateTyped = true)}
						/>
					</Field>
					<ClockField
						legend="Hora (opcional)"
						prefix="pickup-"
						optional
						placeholder={null}
						error={errorOf('pickup_attributes.time')}
						bind:hour={pickupTime.hour}
						bind:minute={pickupTime.minute}
						bind:period={pickupTime.period}
					/>
					<Field label="Método de retorno" id="return-method">
						<Select id="return-method" bind:value={returnMethod} onchange={changeReturnMethod}>
							{#each Object.entries(RETURN_METHOD_LABELS) as [method, label] (method)}
								<option value={method}>{label}</option>
							{/each}
						</Select>
					</Field>
					{#if 'EXTERNAL_CARRIER' === returnMethod}
						{@render carrierPicker('pickup-carrier', 'Transportador del retorno', pickup)}
					{/if}
					<Field
						label="Dirección de recogida"
						id="pickup-address"
						error={errorOf('pickup_attributes.address_1')}
						hint={'CLIENT_RETURN' === returnMethod
							? 'La de la empresa, porque devuelve el cliente. Puedes cambiarla.'
							: 'Sale de la dirección de entrega. Puedes cambiarla.'}
					>
						<div class="address">
							<Input
								id="pickup-address"
								placeholder="Igual a la de entrega"
								aria-invalid={undefined !== errorOf('pickup_attributes.address_1')}
								value={pickupAddress.address1}
								oninput={(event) => typePickup('address1', event.currentTarget.value)}
							/>
							<Input
								aria-label="Dirección de recogida, segunda línea"
								placeholder="(opcional)"
								value={pickupAddress.address2}
								oninput={(event) => typePickup('address2', event.currentTarget.value)}
							/>
						</div>
					</Field>
				</div>
			</div>

			<!-- Warnings never block: they can all show at once and the order still saves. -->
			{#if schedule || eventDateWarnings.length}
				<div class="warnings">
					{#each schedule?.warnings.holidays ?? [] as holiday (holiday.trip)}
						<Notice tone="warning">
							⚠ La {tripLabel(holiday.trip)}, {formatShortDay(holiday.date)}, es festivo ({holiday.label}).
							Puedes continuar igual.
						</Notice>
					{/each}
					{#each schedule?.warnings.clashes ?? [] as clash (`${clash.trip}-${clash.orderId}`)}
						<Notice tone="warning">
							⚠ El pedido #{clash.orderId} también tiene {tripLabel(clash.theirTrip)} el
							{formatShortDay(clash.date)} a las {formatClockTime(clash.time)}. Puedes continuar
							igual.
						</Notice>
					{/each}
					{#each eventDateWarnings as warning (warning)}
						<Notice tone="warning">⚠ {warning}. Puedes continuar igual.</Notice>
					{/each}
				</div>
			{/if}
		</section>

		<OrderLines
			bind:lines={draft.lines}
			products={options.products}
			{availability}
			{rangeLabel}
			datesHint="Escribe las fechas para ver la disponibilidad"
			rentalDays={rentalDayCount}
			lineTotals={totals.lineTotals}
			{errorOf}
			{original}
		/>

		<section class="section">
			<h2 class="section-title">
				<label for="observations">Observaciones para el cliente (opcional)</label>
			</h2>
			<textarea
				class="notes"
				id="observations"
				rows="3"
				placeholder="Ej. Precios incluyen montaje y desmontaje"
				aria-describedby="observations-hint"
				bind:value={draft.observations}></textarea>
			<p class="note" id="observations-hint">Las ve el cliente en su enlace y en la impresión.</p>
		</section>

		{#if null === order}
			<section class="section">
				<h2 class="section-title"><label for="note">Nota (opcional)</label></h2>
				<textarea
					class="notes"
					id="note"
					rows="3"
					placeholder="Ej. Entrar por el portón de servicio"
					aria-describedby="note-hint"
					bind:value={note}></textarea>
				<p class="note" id="note-hint">La ve todo el equipo, nunca el cliente.</p>
			</section>
		{/if}
	</div>

	<div class="order__side">
		<OrderTotals
			bind:discountPercent={draft.discountPercent}
			discount={totals.discount}
			discountNote={draft.discountNote}
			bind:transport={draft.transport}
			total={totals.orderTotal}
			{errorOf}
			transportPlaceholder={isTransportPending ? 'Por acordar' : '$0'}
		/>

		<div class="deposit">
			<Field
				label="Depósito de garantía"
				id="deposit"
				hint="Aparte: no suma al total."
				error={errorOf('deposit_amount')}
			>
				<Input
					id="deposit"
					inputmode="numeric"
					placeholder="$0"
					aria-invalid={undefined !== errorOf('deposit_amount')}
					bind:value={deposit}
				/>
			</Field>
		</div>

		<h2 class="section-title">Pagos</h2>
		{#if order}
			{#if order.payments.length}
				<ul class="detail-list">
					{#each order.payments as payment (payment.id)}
						<li>
							<span>
								{formatLongDay(payment.movementDate)} · {CASH_CONCEPT_LABELS[payment.concept]} ·
								{payment.otherMethod ?? PAYMENT_METHOD_LABELS[payment.method]}
								<span class="meta">Recibo # {formatReceiptNumber(payment.receiptNumber)}</span>
							</span>
							<span>{formatSignedPesos(payment.amount)}</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="note">Sin pagos todavía.</p>
			{/if}
		{:else}
			<p class="note">Los pagos se registran cuando el pedido esté guardado.</p>
		{/if}

		{#if billing}
			<div class="order__billed">
				<Notice tone="warning">
					Este pedido está en la cuenta de cobro Nº {billing.receivableId}: reimprímala si ya la
					entregó.
				</Notice>
			</div>
		{/if}

		<div class="order__save">
			<Button type="submit" disabled={isSaving}>
				{original ? 'Guardar extensión' : 'Guardar pedido'}
			</Button>
		</div>
	</div>
</form>

<UnsavedChangesGuard form={FORM_ID} />

{#if form?.shortages}
	{@const shortages = form.shortages}
	<Modal bind:open={isShortageOpen} title="Supera el inventario para esas fechas">
		{#snippet body()}
			{#each shortages as shortage (shortage.productId)}
				<span class="shortage">Faltan {shortage.short} {shortage.name}</span>
			{/each}
		{/snippet}
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (isShortageOpen = false)}>
				Volver
			</Button>
			<!-- The submitter's name and value post `force`: the same order, saved short. -->
			<Button type="submit" form={FORM_ID} name="force" value="1" size="md" disabled={isSaving}>
				Guardar de todos modos
			</Button>
		{/snippet}
	</Modal>
{/if}

<style>
	p {
		margin: 0;
	}

	.order {
		display: flex;
		flex-direction: column;
		gap: var(--space-11);
	}

	.order__main,
	.order__side {
		display: flex;
		flex-direction: column;
		gap: var(--space-9);
		min-width: 0;
	}

	.order__notice {
		margin-bottom: calc(-1 * var(--space-4));
	}

	.order__billed,
	.order__save {
		margin-top: var(--space-4);
	}

	.section-title {
		margin: var(--space-4) 0 0;
	}

	.field-row {
		display: flex;
		gap: var(--control-gap);
	}

	.field-row > :global(*) {
		flex: 1;
		min-width: 0;
	}

	/* Side by side on a phone, a long name gets cut off. */
	.field-row--stack {
		flex-direction: column;
		gap: var(--space-9);
	}

	/* The delivery address always shows a hint line, blank if need be, so both trips end level.
	   A taller one (a carrier, an extension's hint) leaves the other short, not stretched. */
	.trips {
		display: grid;
		gap: var(--space-8);
		align-items: start;
	}

	.trip {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
	}

	.warnings {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.address {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.section {
		display: flex;
		flex-direction: column;
		gap: var(--space-9);
	}

	/* Closer to its fields than they are to each other, so it reads as their title. */
	.section .section-title {
		margin: 0 0 calc(var(--space-5) - var(--space-9));
	}

	.notes {
		box-sizing: border-box;
		width: 100%;
		padding: var(--space-6) var(--space-7);
		margin: 0;
		font: var(--type-input);
		color: var(--text-body);
		resize: vertical;
		outline: none;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-input);
	}

	.notes:focus-visible {
		border-color: var(--border-strong);
	}

	.detail-list .meta {
		display: block;
	}

	.shortage {
		display: block;
	}

	@container (width >= 1024px) {
		.trips {
			position: relative;
			grid-template-columns: 1fr 1fr;
			column-gap: calc(2 * var(--space-8));
		}

		/* The line between the trips: on the grid, so it runs the taller one's height. */
		.trips::before {
			position: absolute;
			inset-block: 0;
			left: 50%;
			content: '';
			border-left: var(--border-w-hair) solid var(--border-default);
		}

		.field-row--stack {
			flex-direction: row;
			gap: var(--control-gap);
		}
	}

	/* A desktop: the order on the left, its money and saving in a column on the right. */
	@container (width >= 1280px) {
		.order {
			display: grid;
			grid-template-columns: minmax(0, 2fr) minmax(300px, 1fr);
			column-gap: var(--space-12);
			align-items: start;
		}

		.order__notice {
			grid-column: 1 / -1;
			margin-bottom: 0;
		}

		.order__side {
			position: sticky;
			top: 0;
			padding-left: var(--space-12);
			border-left: var(--border-w-hair) solid var(--border-default);
		}
	}
</style>
