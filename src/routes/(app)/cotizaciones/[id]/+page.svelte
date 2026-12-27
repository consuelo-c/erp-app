<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { carryVolver, volverSearch } from '#lib/navigation.ts';
	import { page } from '$app/state';
	import { allowedAction } from '#lib/allows.ts';
	import ActionMenu, { type MenuAction } from '#lib/components/ActionMenu.svelte';
	import Badge, { QUOTE_STATE_TONES } from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import FormBanner from '#lib/components/FormBanner.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import NextStep from '#lib/components/NextStep.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { formatLongDay, getInstantDate } from '#lib/datetime.ts';
	import { formatPesos } from '#lib/format.ts';
	import { discountLabel, sortLinesByName } from '#lib/orders.ts';
	import { createMessageErrors } from '#lib/form-errors.svelte.ts';
	import { QUOTE_STATE_LABELS, TRANSPORTED_BY_LABELS } from '#lib/labels.ts';
	import ClientObservations from '../../ClientObservations.svelte';
	import NoteThread from '../../NoteThread.svelte';
	import ReachLines from '../../ReachLines.svelte';
	import type { SubmitFunction } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const quote = $derived(data.quote);
	const id = $derived(String(quote.id));

	const cancel = createMessageErrors(null, 'cancelMessage', () => form?.cancelMessage);

	let isAddNoteOpen = $state(false);
	let isCancelOpen = $state(false);

	function startCancel() {
		cancel.reset();
		isCancelOpen = true;
	}

	function closeOnSuccess(): SubmitFunction {
		return () =>
			async ({ result, update }) => {
				if ('success' === result.type) {
					isCancelOpen = false;
				}
				await update({ reset: false });
			};
	}

	let copyNotice = $state<string | null>(null);
	let copyTimer: ReturnType<typeof setTimeout> | undefined;

	async function copyClientLink(token: string) {
		const link = new URL(resolve('/mi-cotizacion/[token]', { token }), page.url.origin);
		try {
			await navigator.clipboard.writeText(link.href);
			copyNotice = 'Enlace copiado';
		} catch {
			copyNotice = 'No se pudo copiar el enlace';
		}
		clearTimeout(copyTimer);
		copyTimer = setTimeout(() => (copyNotice = null), 3000);
	}

	const convertStep = $derived(
		allowedAction(
			{
				label: 'Convertir en pedido',
				icon: 'file-check',
				group: 'edit',
				href: resolve('/(app)/cotizaciones/[id]/convertir', { id: String(id) })
			},
			quote.allows.convert
		)
	);

	const menuActions: (MenuAction | false)[] = $derived([
		{
			label: 'Imprimir',
			icon: 'printer',
			group: 'view',
			href: resolve('/(app)/cotizaciones/[id]/impresion', { id })
		},
		{
			label: 'Historial',
			icon: 'file',
			group: 'view',
			href: resolve('/(app)/cotizaciones/[id]/historial', { id })
		},
		!!data.publicToken &&
			allowedAction(
				{
					label: 'Copiar enlace del cliente',
					icon: 'copy',
					group: 'view',
					onclick: () => data.publicToken && copyClientLink(data.publicToken)
				},
				quote.allows.clientLink
			),
		allowedAction(
			{
				label: 'Editar',
				icon: 'edit',
				group: 'edit',
				href: carryVolver(resolve('/(app)/cotizaciones/[id]/editar', { id }), page.url)
			},
			quote.allows.edit
		),
		{
			label: 'Cotizar de nuevo',
			icon: 'repeat',
			group: 'edit',
			href: `${resolve('/(app)/cotizaciones/nueva')}?desde=${id}`
		},
		null === quote.allows.cancel && {
			label: 'Cancelar cotización',
			icon: 'ban',
			group: 'danger',
			onclick: startCancel
		},
		{
			label: 'Agregar nota',
			icon: 'sticky-note',
			group: 'notes',
			onclick: () => (isAddNoteOpen = true)
		}
	]);
</script>

<svelte:head>
	<title>Cotización #{quote.id} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader title="Cotización #{quote.id}" backHref={data.volver}>
			{#snippet actions()}
				<Badge tone={QUOTE_STATE_TONES[quote.state]}>{QUOTE_STATE_LABELS[quote.state]}</Badge>
				<ActionMenu actions={menuActions} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if page.url.searchParams.has('guardado')}
		<div class="lead-notice">
			<Notice tone="success">
				Cotización guardada con éxito{#if null === quote.allows.convert}.
					<a href={resolve('/(app)/cotizaciones/[id]/convertir', { id: String(quote.id) })}>
						Convertir en pedido
					</a>{/if}
			</Notice>
		</div>
	{/if}

	{#if null !== quote.orderId}
		<div class="lead-notice">
			<Notice tone="info">
				Convertida en el pedido
				<a
					href="{resolve('/(app)/pedidos/[id]', { id: String(quote.orderId) })}{volverSearch(
						page.url
					)}"
				>
					#{quote.orderId}
				</a>
			</Notice>
		</div>
	{/if}

	<div class="order-detail">
		<div class="order-detail__main">
			<h2 class="section-title client-name">{quote.client.name}</h2>
			<div class="reach">
				<ReachLines phone={quote.client.phone} whatsapp={quote.client.whatsapp} />
			</div>

			<h2 class="section-title">Evento</h2>
			<ul class="detail-list">
				<li>
					<span>Fecha del evento</span>
					<span>{null === quote.eventDate ? 'Sin fecha' : formatLongDay(quote.eventDate)}</span>
				</li>
				{#if quote.address1}
					<li class="detail-list__row--plain">
						<span>Lugar del evento</span>
						<span class="place">
							<a
								href="https://www.google.com/maps/search/?api=1&query={encodeURIComponent(
									quote.address1
								)}"
								target="_blank"
								rel="noopener"
							>
								{quote.address1}
							</a>
							{#if quote.address2}<span class="meta">{quote.address2}</span>{/if}
						</span>
					</li>
				{/if}
				<li class="detail-list__row--plain">
					<span>Quién transporta</span><span>{TRANSPORTED_BY_LABELS[quote.transportedBy]}</span>
				</li>
				<li class="detail-list__row--plain">
					<span>Días cobrados</span><span>{quote.rentalDays}</span>
				</li>
			</ul>

			<ClientObservations observations={quote.observations} />

			<h2 class="section-title">Vigencia</h2>
			<ul class="detail-list">
				<li class="detail-list__row--plain">
					<span>Fecha</span><span>{formatLongDay(getInstantDate(quote.createdAt))}</span>
				</li>
				<li><span>Válida hasta</span><span>{formatLongDay(quote.validUntil)}</span></li>
			</ul>

			<h2 class="section-title">Productos ({quote.items.length})</h2>
			<ul class="detail-list">
				{#each sortLinesByName(quote.items) as item (item.product_id)}
					<li class="detail-list__row--plain">
						<span>
							{item.name} <b>× {item.qty}</b>
							<span class="meta">
								Lista {formatPesos(item.list_price)} · Cobrado {formatPesos(item.unit_price)}
							</span>
							{#if quote.inactiveProductIds.includes(item.product_id)}
								<span class="meta">Producto inactivo</span>
							{/if}
						</span>
						<span>{formatPesos(item.line_total)}</span>
					</li>
				{/each}
			</ul>
		</div>
		<aside class="order-detail__side">
			<h2 class="section-title">Totales</h2>
			<ul class="detail-list">
				<li class="detail-list__row--plain">
					<span>Subtotal</span><span>{formatPesos(quote.itemsTotal)}</span>
				</li>
				<li class="detail-list__row--plain">
					<span>{discountLabel(quote)}</span>
					<span>{0 === quote.discount ? formatPesos(0) : `−${formatPesos(quote.discount)}`}</span>
				</li>
				<li class="detail-list__row--plain">
					<span>Transporte</span>
					<span>
						{null === quote.transportCost ? 'Por acordar' : formatPesos(quote.transportCost)}
					</span>
				</li>
				<li class="detail-list__row--strong">
					<span>{null === quote.transportCost ? 'Total sin transporte' : 'Total'}</span>
					<span>{formatPesos(quote.quoteTotal)}</span>
				</li>
			</ul>

			<div class="order-detail__notes--spaced">
				<NoteThread
					notes={quote.notes}
					bind:isAddOpen={isAddNoteOpen}
					addMessage={form?.addNoteMessage}
					changeMessage={form?.changeNoteMessage}
				/>
			</div>

			<div class="order-detail__step">
				<NextStep
					primary={convertStep && !convertStep.disabled
						? convertStep
						: { label: 'Convertir en pedido (PROTOTYPE)', href: '#' }}
				/>
			</div>
		</aside>
	</div>

	{#if copyNotice}
		<p class="copy-notice" role="status">{copyNotice}</p>
	{/if}
</Screen>

{#if null === quote.allows.cancel}
	<Modal
		bind:open={isCancelOpen}
		title="Cancelar cotización #{quote.id}"
		body="La cotización queda cancelada y no se puede reactivar. Para retomarla, «Cotizar de nuevo»."
	>
		<form
			id="cancel"
			method="POST"
			action="?/cancelar"
			novalidate
			use:enhance={cancel.submit(closeOnSuccess())}
		>
			<FormBanner message={cancel.errors.banner} />
		</form>
		{#snippet actions()}
			<Button type="button" variant="secondary" onclick={() => (isCancelOpen = false)}>
				Volver
			</Button>
			<Button type="submit" form="cancel" size="md">Cancelar cotización</Button>
		{/snippet}
	</Modal>
{/if}

<style>
	p {
		margin: 0;
	}

	.lead-notice {
		margin-bottom: var(--space-8);
	}

	.client-name {
		margin-bottom: var(--space-2);
	}

	.reach {
		margin-bottom: var(--space-11);
	}

	.place {
		text-align: right;
	}

	.detail-list .meta {
		display: block;
	}

	.copy-notice {
		position: sticky;
		bottom: 0;
		padding: var(--space-6) var(--space-7);
		margin-top: var(--space-8);
		font: var(--weight-semibold) var(--text-base) / 1.3 var(--font-sans);
		color: var(--surface-card);
		text-align: center;
		background: var(--text-body);
		border-radius: var(--radius-input);
		box-shadow: var(--shadow-dialog);
	}
</style>
