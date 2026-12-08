<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatLongDay } from '$lib/datetime';
	import { formatReceiptNumber, formatSignedPesos } from '$lib/format';
	import { CASH_CONCEPT_LABELS, PAYMENT_METHOD_LABELS } from '$lib/labels';
	import type { OrderPayment } from '$lib/server/services/orders';

	// The money on an order or a cuenta de cobro. On a cuenta, `orderId` marks what was paid on one of
	// its orders. A Caja reader opens each movement in Caja, where its receipt is printed; anyone
	// else reads it as plain text.
	type Payment = OrderPayment & { orderId?: number | null };

	let { payments, readsCashBook }: { payments: Payment[]; readsCashBook: boolean } = $props();

	// A damage charge kept from the deposit and its retention read as one operation.
	function paymentTitle(payment: Payment): string {
		const concept = CASH_CONCEPT_LABELS[payment.concept];
		if (null !== payment.pairedReceiptNumber) {
			return `${concept} · ${'DAMAGE_CHARGE' === payment.concept ? 'del depósito' : 'retenido'}`;
		}
		return payment.orderId ? `${concept} · Pedido #${payment.orderId}` : concept;
	}

	// The method, and who a carrier payment went to: the client is the order's own. A charge kept
	// from the deposit has no method, so it says what it's for; its retention, which charge it goes with.
	function paymentMeta(payment: Payment): string {
		const day = formatLongDay(payment.movementDate);
		if (null !== payment.pairedReceiptNumber && payment.amount < 0) {
			return `${day} · va con el cobro # ${formatReceiptNumber(payment.pairedReceiptNumber)}`;
		}
		const method =
			null === payment.pairedReceiptNumber
				? (payment.otherMethod ?? PAYMENT_METHOD_LABELS[payment.method])
				: payment.description;
		const payee = 'CARRIER_PAYMENT' === payment.concept ? payment.payee : null;
		return [day, method, payee, receiptName(payment)].filter(Boolean).join(' · ');
	}

	function receiptName(payment: Payment): string {
		const title = 0 < payment.amount ? 'Recibo de caja' : 'Comprobante de egreso';
		return `${title} # ${formatReceiptNumber(payment.receiptNumber)}`;
	}
</script>

{#if 0 === payments.length}
	<p class="note">Sin pagos todavía.</p>
{:else}
	<ul class="payments">
		{#each payments as payment (payment.id)}
			<li class="payment">
				<div class="payment__head">
					{#if readsCashBook}
						<a href={resolve('/(app)/caja/[id]', { id: String(payment.id) })}
							>{paymentTitle(payment)}</a
						>
					{:else}
						<span>{paymentTitle(payment)}</span>
					{/if}
					<b>{formatSignedPesos(payment.amount)}</b>
				</div>
				<p class="meta payment__meta">{paymentMeta(payment)}</p>
			</li>
		{/each}
	</ul>
{/if}

<style>
	.payments {
		padding: 0;
		margin: 0;
		list-style: none;
		border-top: var(--border-w-strong) solid var(--border-strong);
	}

	.payment {
		padding: var(--space-6) 0;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.payment__meta {
		margin: var(--space-1) 0 0;
	}

	.payment__head {
		display: flex;
		gap: var(--space-6);
		justify-content: space-between;
		font-size: var(--text-base);
	}
</style>
