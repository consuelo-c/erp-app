<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatBalance, formatPesos, formatReceiptNumber } from '$lib/format';
	import Notice from '$lib/components/Notice.svelte';
	import type { MoneyRow } from '$lib/server/services/order-money';
	import type { OrderPayment } from '$lib/server/services/orders';

	type Props = {
		payment: OrderPayment;
		rows: MoneyRow[];
		envelope: { amount: number; employeeId: number } | null;
	};

	let { payment, rows, envelope }: Props = $props();

	const isBilled = $derived(rows.some((row) => 'receivable' === row.kind));
	const standing = $derived(
		rows.find((row) => 'owedToClient' === row.kind || ('balance' === row.kind && !isBilled))
	);
	const text = $derived(
		[
			`Pago registrado: ${formatPesos(Math.abs(payment.amount))}`,
			'CASH' === payment.method ? 'en efectivo' : 'por transferencia',
			'·',
			0 < payment.amount ? 'Recibo de caja' : 'Comprobante de egreso',
			`# ${formatReceiptNumber(payment.receiptNumber)}.`,
			standing ? `${standing.label} ${formatBalance(standing.amount ?? 0)}.` : ''
		]
			.filter((part) => '' !== part)
			.join(' ')
	);
</script>

<Notice tone="success">
	{text}
	{#if envelope}
		<a href={resolve('/(app)/efectivo/[persona]', { persona: String(envelope.employeeId) })}>
			Tienes {formatPesos(envelope.amount)} por entregar
		</a>
	{/if}
</Notice>
