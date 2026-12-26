<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { allowedAction } from '#lib/allows.ts';
	import { volverSearch, withVolver } from '#lib/navigation.ts';
	import ActionMenu, { type MenuAction } from '#lib/components/ActionMenu.svelte';
	import Button from '#lib/components/Button.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Screen from '#lib/components/Screen.svelte';
	import ScreenHeader from '#lib/components/ScreenHeader.svelte';
	import { formatInstant, formatLongDay } from '#lib/datetime.ts';
	import { formatPesos, formatReceiptNumber, formatSignedPesos } from '#lib/format.ts';
	import { CASH_CONCEPT_LABELS, PAYMENT_METHOD_LABELS } from '#lib/labels.ts';
	import type { ReceiptReference } from '#lib/server/services/cash.ts';
	import NoteThread from '../../NoteThread.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const movement = $derived(data.movement);
	const id = $derived(String(movement.id));
	const isInflow = $derived(0 < movement.amount);

	let isAddNoteOpen = $state(false);

	const isJustRecorded = $derived('registrado' === page.url.searchParams.get('aviso'));
	const isJustEdited = $derived('editado' === page.url.searchParams.get('aviso'));

	function receiptTitle({ amount }: ReceiptReference): string {
		return 0 < amount ? 'Recibo de caja' : 'Comprobante de egreso';
	}

	function receiptName(receipt: ReceiptReference): string {
		return `${receiptTitle(receipt)} # ${formatReceiptNumber(receipt.receiptNumber)}`;
	}

	const printReceiptLabel = $derived(
		isInflow ? 'Imprimir recibo de caja' : 'Imprimir comprobante de egreso'
	);
	const receiptHref = $derived(
		`${resolve('/(app)/caja/comprobante')}?${new URLSearchParams({ movimiento: id })}`
	);
	const editHref = $derived(
		`${resolve('/(app)/pagos')}?${new URLSearchParams({ movimiento: id, modo: 'editar' })}`
	);

	const title = $derived.by(() => {
		if (movement.reverses) {
			return `Movimiento contrario de #${formatReceiptNumber(movement.reverses.receiptNumber)}`;
		}
		const concept = CASH_CONCEPT_LABELS[movement.concept];
		if (null !== movement.receivableId) {
			return `${concept} · Nº ${movement.receivableId}`;
		}
		if (null !== movement.orderId) {
			return `${concept} · #${movement.orderId}`;
		}
		return null === movement.weekNumber ? concept : `${concept} · semana ${movement.weekNumber}`;
	});

	const originHref = $derived.by(() => {
		if (null !== movement.receivableId) {
			return withVolver(
				resolve('/(app)/cuentas-de-cobro/[id]', { id: String(movement.receivableId) }),
				page.url
			);
		}
		if (null !== movement.orderId) {
			return withVolver(resolve('/(app)/pedidos/[id]', { id: String(movement.orderId) }), page.url);
		}
		if (movement.settlement && data.canOpenPayroll) {
			return resolve('/(app)/nomina/[id]', { id: String(movement.settlement.runId) });
		}
		return undefined;
	});

	const canOffset = $derived(null === movement.allows.offset);

	const textOnlyReason = $derived.by(() => {
		const { lockedFields } = movement;
		const reasons = [lockedFields.movement_date, lockedFields.payment_method, lockedFields.amount];
		if (reasons.some((reason) => undefined === reason)) {
			return null;
		}
		return [...new Set(reasons)].join(' ');
	});

	const menuHint = $derived(
		null === movement.allows.edit && canOffset
			? 'Editar cambia la descripción. Para corregir el valor, registra un movimiento contrario.'
			: undefined
	);

	const menuActions: (MenuAction | false)[] = $derived([
		null === movement.allows.print && {
			label: printReceiptLabel,
			icon: 'printer',
			group: 'view',
			href: receiptHref
		},
		null === movement.allows.edit && {
			label: 'Editar',
			icon: 'edit',
			group: 'edit',
			href: editHref
		},
		'PAYROLL' === movement.concept &&
			null !== movement.settlement &&
			data.canOpenPayroll && {
				label: 'Ver comprobante de nómina',
				icon: 'printer',
				group: 'view',
				href: resolve('/(app)/nomina/[id]/comprobante', { id: String(movement.settlement.runId) })
			},
		undefined !== originHref && {
			label: 'Ver origen',
			icon: 'external-link',
			group: 'view',
			href: originHref
		},
		'PAYROLL' === movement.concept
			? null !== movement.settlement &&
				data.canOpenPayroll && {
					label: 'Anular pago en la liquidación',
					icon: 'external-link',
					group: 'danger',
					href: resolve('/(app)/nomina/[id]', { id: String(movement.settlement.runId) })
				}
			: allowedAction(
					{
						label: 'Registrar movimiento contrario',
						icon: 'repeat',
						group: 'money',
						href: `${resolve('/(app)/pagos')}?${new URLSearchParams({ movimiento: id, modo: 'corregir' })}`
					},
					movement.allows.offset
				),
		{
			label: 'Agregar nota',
			icon: 'sticky-note',
			group: 'notes',
			onclick: () => (isAddNoteOpen = true)
		}
	]);
</script>

<svelte:head>
	<title>{title} · Banquetes Consuelo C</title>
</svelte:head>

<Screen>
	{#snippet header()}
		<ScreenHeader {title} backHref={data.volver}>
			{#snippet actions()}
				<ActionMenu actions={menuActions} hint={menuHint} />
			{/snippet}
		</ScreenHeader>
	{/snippet}

	{#if isJustRecorded}
		<div class="lead-notice">
			<Notice tone="success">
				Movimiento registrado con éxito
				{#if data.envelope}
					<a
						href={resolve('/(app)/efectivo/[persona]', {
							persona: String(data.envelope.employeeId)
						})}
					>
						{data.envelope.name} tiene {formatPesos(data.envelope.amount)} por entregar
					</a>
				{/if}
			</Notice>
		</div>
	{/if}
	{#if isJustEdited}
		<div class="lead-notice">
			<Notice tone="success">Movimiento editado con éxito</Notice>
		</div>
	{/if}

	<ul class="detail-list">
		<li><span>Tipo</span><span>{isInflow ? 'Entrada' : 'Salida'}</span></li>
		{#if movement.description}
			<li><span>Descripción</span><span>{movement.description}</span></li>
		{/if}
		<li>
			<span>{isInflow ? 'Recibido de' : 'Pagado a'}</span><span>
				{movement.employeeName ?? movement.payee ?? ''}
			</span>
		</li>
		{#if null !== movement.weekNumber}
			<li><span>Nómina</span><span>Semana {movement.weekNumber}</span></li>
		{/if}
		{#if null !== movement.orderId}
			<li>
				<span>Pedido</span><span>
					<a
						href="{resolve('/(app)/pedidos/[id]', { id: String(movement.orderId) })}{volverSearch(
							page.url
						)}"
					>
						#{movement.orderId}
					</a>
				</span>
			</li>
		{/if}
		{#if null !== movement.receivableId}
			<li>
				<span>Cuenta de cobro</span><span>
					<a
						href="{resolve('/(app)/cuentas-de-cobro/[id]', {
							id: String(movement.receivableId)
						})}{volverSearch(page.url)}"
					>
						Nº {movement.receivableId}
					</a>
				</span>
			</li>
		{/if}
		<li>
			<span>Método</span><span>
				{movement.otherMethod ?? PAYMENT_METHOD_LABELS[movement.method]}
			</span>
		</li>
		{#if movement.bankAccount}
			<li>
				<span>{isInflow ? 'Banco' : 'Cuenta de destino'}</span><span>{movement.bankAccount}</span>
			</li>
		{/if}
		<li><span>Fecha</span><span>{formatLongDay(movement.movementDate)}</span></li>
		<li><span>Registrado por</span><span>{movement.recordedBy}</span></li>
		<li><span>Registrado el</span><span>{formatInstant(movement.recordedAt)}</span></li>
		<li>
			<span>{receiptTitle(movement)}</span><span>
				# {formatReceiptNumber(movement.receiptNumber)}
			</span>
		</li>
		{#if movement.reverses}
			<li><span>Corrige</span><span>{receiptName(movement.reverses)}</span></li>
		{/if}
		{#if movement.reversedBy}
			<li><span>Corregido con</span><span>{receiptName(movement.reversedBy)}</span></li>
		{/if}
		<li class="detail-list__row--strong">
			<span>Valor</span><span>{formatSignedPesos(movement.amount)}</span>
		</li>
	</ul>
	{#if movement.edited}
		<p class="meta edited">
			Editado · {movement.edited.by} · {formatInstant(movement.edited.at)}
		</p>
	{/if}

	<NoteThread
		notes={movement.notes}
		bind:isAddOpen={isAddNoteOpen}
		addMessage={form?.addNoteMessage}
		changeMessage={form?.changeNoteMessage}
	/>

	{#if isJustRecorded}
		<div class="screen__action detail-actions">
			<Button href={receiptHref}>{printReceiptLabel}</Button>
		</div>
	{/if}
	{#if null === movement.allows.edit && textOnlyReason}
		<p class="note">{textOnlyReason}</p>
	{/if}
</Screen>

<style>
	.lead-notice {
		margin-bottom: var(--space-6);
	}

	.edited {
		margin: var(--space-4) 0 0;
	}

	.detail-actions {
		margin-top: var(--space-10);
	}
</style>
