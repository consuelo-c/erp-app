<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { online } from 'svelte/reactivity/window';
	import Button from '#lib/components/Button.svelte';
	import ClockField from '#lib/components/ClockField.svelte';
	import Field from '#lib/components/Field.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Input from '#lib/components/Input.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import UnsavedChangesGuard from '#lib/components/UnsavedChangesGuard.svelte';
	import { toDialTime } from '#lib/datetime.ts';
	import { FRANJA_LABELS, franjaOfTime, readTripTimeKind, type TripTime } from '#lib/franja.ts';
	import {
		createFormErrors,
		provideFormErrors,
		withBannerScroll
	} from '#lib/form-errors.svelte.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const order = $derived(data.order);
	const isOffline = $derived(false === online.current);
	const backHref = $derived(
		`${resolve('/(app)/despachos/[id]', { id: String(order.id) })}${page.url.search}`
	);

	const empty = { hour: '', minute: '', period: '' as 'am' | 'pm' | '' };

	function dialOf(trip: TripTime) {
		return 'EXACT' === readTripTimeKind(trip) && null !== trip.time
			? toDialTime(trip.time)
			: { ...empty };
	}

	function franjaHintOf(trip: TripTime): string | null {
		const franja = 'FRANJA' === readTripTimeKind(trip) ? franjaOfTime(trip.time) : null;
		return null === franja
			? null
			: `Franja: ${FRANJA_LABELS[franja]}. Escribe la hora para reemplazar la franja.`;
	}

	/* svelte-ignore state_referenced_locally */
	let deliveryDate = $state(order.deliveryDate);
	/* svelte-ignore state_referenced_locally */
	let deliveryTime = $state(dialOf(order.delivery));
	/* svelte-ignore state_referenced_locally */
	let pickupDate = $state(order.pickupDate);
	/* svelte-ignore state_referenced_locally */
	let pickupTime = $state(dialOf(order.pickup));

	const OFFLINE = 'Sin conexión. Guardar necesita señal.';
	const errors = createFormErrors(() => form);
	provideFormErrors(errors);
	const errorOf = errors.of;
</script>

<svelte:head>
	<title>Fechas y horas · Pedido #{order.id} · Despachos · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Fechas y horas" {backHref} />
	{/snippet}

	<UnsavedChangesGuard form="reschedule" />

	<form
		id="reschedule"
		class="form-stack"
		method="POST"
		novalidate
		use:enhance={withBannerScroll()}
	>
		<FormBanner message={isOffline ? OFFLINE : errors.banner} />
		<p class="meta">Pedido #{order.id} · {order.client.name}</p>

		{#if data.trips.delivery}
			<Field label="↑ Entrega" id="delivery_date" error={errorOf('delivery_date')}>
				<Input
					id="delivery_date"
					name="delivery_date"
					type="date"
					required
					aria-invalid={undefined !== errorOf('delivery_date')}
					bind:value={deliveryDate}
				/>
			</Field>
			<ClockField
				legend="Hora de entrega"
				prefix="delivery_"
				placeholder={null}
				error={errorOf('delivery_time')}
				bind:hour={deliveryTime.hour}
				bind:minute={deliveryTime.minute}
				bind:period={deliveryTime.period}
			/>
			{#if franjaHintOf(order.delivery)}
				<p class="meta">{franjaHintOf(order.delivery)}</p>
			{/if}
		{/if}
		{#if data.trips.pickup}
			<Field label="↓ Recogida" id="pickup_date" error={errorOf('pickup_date')}>
				<Input
					id="pickup_date"
					name="pickup_date"
					type="date"
					required
					aria-invalid={undefined !== errorOf('pickup_date')}
					bind:value={pickupDate}
				/>
			</Field>
			<ClockField
				legend="Hora de recogida"
				prefix="pickup_"
				placeholder={null}
				error={errorOf('pickup_time')}
				bind:hour={pickupTime.hour}
				bind:minute={pickupTime.minute}
				bind:period={pickupTime.period}
			/>
			{#if franjaHintOf(order.pickup)}
				<p class="meta">{franjaHintOf(order.pickup)}</p>
			{/if}
		{/if}

		<div class="screen__action">
			<Button href={backHref} variant="secondary">Cancelar</Button>
			<Button type="submit" disabled={isOffline}>Guardar</Button>
		</div>
	</form>
</Screen>
