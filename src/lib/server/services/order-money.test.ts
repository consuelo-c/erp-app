import { expect, test } from 'vitest';
import { buildMoneyStatement, type MoneyFigures } from './order-money';

const figures: MoneyFigures = {
	orderTotal: 1180000,
	netInstallments: 590000,
	depositAgreed: 200000,
	depositHeld: 200000,
	depositReceived: 200000,
	damageCharged: 0,
	status: 'DELIVERED',
	receivableId: null,
	hasIncident: false
};

test('an unbilled order reads Total, Pagado, Saldo and the two deposit rows', () => {
	expect(buildMoneyStatement(figures).rows).toEqual([
		{ kind: 'total', label: 'Total', amount: 1180000, isStrong: true },
		{ kind: 'paid', label: 'Pagado', amount: 590000, isStrong: false },
		{ kind: 'balance', label: 'Saldo', amount: 590000, isStrong: true },
		{ kind: 'depositAgreed', label: 'Depósito acordado', amount: 200000, isStrong: false },
		{ kind: 'depositReceived', label: 'Depósito recibido', amount: 200000, isStrong: false }
	]);
});

test("an unbilled order's concepts", () => {
	expect(buildMoneyStatement(figures).concepts).toEqual({
		INSTALLMENT: {
			pending: 590000,
			limit: 590000,
			overLimitMessage: 'Supera el saldo del pedido ($590.000).',
			refusal: null
		},
		SECURITY_DEPOSIT: { pending: 0, limit: null, overLimitMessage: null, refusal: null },
		INSTALLMENT_REFUND: {
			pending: 0,
			limit: 590000,
			overLimitMessage: 'Devuelve más de lo pagado ($590.000).',
			refusal: null
		},
		DEPOSIT_REFUND: {
			pending: 200000,
			limit: 200000,
			overLimitMessage: 'Devuelve más del depósito recibido ($200.000).',
			refusal: null
		},
		CARRIER_PAYMENT: { pending: 0, limit: null, overLimitMessage: null, refusal: null },
		CANCELLATION_FEE: {
			pending: 0,
			limit: null,
			overLimitMessage: null,
			refusal: 'Solo un pedido cancelado tiene cargo por cancelación.',
			sources: {
				INSTALLMENTS: { cap: 590000, message: 'Supera lo pagado ($590.000).' },
				DEPOSIT: { cap: 200000, message: 'Supera el depósito recibido ($200.000).' }
			}
		},
		DAMAGE_CHARGE: {
			pending: 0,
			limit: null,
			overLimitMessage: null,
			refusal: 'El cobro por novedad necesita una novedad activa en el pedido.',
			sources: {
				DEPOSIT: {
					cap: 200000,
					message: 'Supera el depósito recibido ($200.000). Cobra el resto con «Dinero nuevo».'
				}
			}
		}
	});
});

test('a billed order reads its own Pagado and Saldo, the cuenta as a row with no amount', () => {
	const money = buildMoneyStatement({ ...figures, receivableId: 7 });
	expect(money.rows.map((row) => row.kind)).toEqual([
		'total',
		'paid',
		'balance',
		'receivable',
		'depositAgreed',
		'depositReceived'
	]);
	expect(money.rows[3]).toEqual({
		kind: 'receivable',
		label: 'Cuenta de cobro Nº 7',
		amount: null,
		isStrong: false
	});
	expect(money.concepts.INSTALLMENT.refusal).toBe('El pago va en la cuenta de cobro Nº 7.');
	expect(money.concepts.INSTALLMENT.pending).toBe(590000);
});

test('a cancelled order reads «A favor del cliente», its Pagado plus the deposit held, not Saldo', () => {
	const money = buildMoneyStatement({ ...figures, status: 'CANCELLED' });
	expect(money.rows.slice(0, 3)).toEqual([
		{ kind: 'total', label: 'Total', amount: 1180000, isStrong: true },
		{ kind: 'paid', label: 'Pagado', amount: 590000, isStrong: false },
		{ kind: 'owedToClient', label: 'A favor del cliente', amount: 790000, isStrong: true }
	]);
	expect(money.rows.some((row) => 'balance' === row.kind)).toBe(false);
	expect(money.concepts.CANCELLATION_FEE.refusal).toBeNull();
});

test('a cancelled billed order reads its own figures and the cuenta, its fee capped at its own Pagado', () => {
	const money = buildMoneyStatement({ ...figures, status: 'CANCELLED', receivableId: 7 });
	expect(money.rows.map((row) => [row.kind, row.amount])).toEqual([
		['total', 1180000],
		['paid', 590000],
		['owedToClient', 790000],
		['receivable', null],
		['depositAgreed', 200000],
		['depositReceived', 200000]
	]);
	expect(money.concepts.CANCELLATION_FEE.sources?.INSTALLMENTS).toEqual({
		cap: 590000,
		message: 'Supera lo pagado ($590.000).'
	});
});

test('an order paid over its total reads a negative Saldo, and «Pago» is refused', () => {
	const money = buildMoneyStatement({ ...figures, netInstallments: 1200000 });
	expect(money.rows[2]).toEqual({
		kind: 'balance',
		label: 'Saldo',
		amount: -20000,
		isStrong: true
	});
	expect(money.concepts.INSTALLMENT).toMatchObject({
		pending: 0,
		refusal: 'Este pedido ya está pagado.'
	});
	expect(money.concepts.INSTALLMENT_REFUND.limit).toBe(1200000);
});

test('an order with no deposit still reads both deposit rows at $0', () => {
	const money = buildMoneyStatement({
		...figures,
		depositAgreed: 0,
		depositHeld: 0,
		depositReceived: 0
	});
	expect(money.rows.slice(-2)).toEqual([
		{ kind: 'depositAgreed', label: 'Depósito acordado', amount: 0, isStrong: false },
		{ kind: 'depositReceived', label: 'Depósito recibido', amount: 0, isStrong: false }
	]);
	expect(money.concepts.SECURITY_DEPOSIT.pending).toBe(0);
	expect(money.concepts.DEPOSIT_REFUND).toMatchObject({
		pending: 0,
		limit: 0,
		overLimitMessage: 'Devuelve más del depósito recibido ($0).'
	});
});

test('a deposit partly refunded reads what is held, and nothing is pending again', () => {
	const money = buildMoneyStatement({ ...figures, depositHeld: 50000 });
	expect(money.rows.at(-1)).toEqual({
		kind: 'depositReceived',
		label: 'Depósito recibido',
		amount: 50000,
		isStrong: false
	});
	expect(money.concepts.SECURITY_DEPOSIT.pending).toBe(0);
	expect(money.concepts.DEPOSIT_REFUND.pending).toBe(50000);
	expect(money.concepts.DAMAGE_CHARGE.sources?.DEPOSIT?.cap).toBe(50000);
});

test('a damage charge in new money reads «Cobrado por novedades» apart from Pagado and Saldo', () => {
	const money = buildMoneyStatement({ ...figures, damageCharged: 30000, hasIncident: true });
	expect(money.rows.map((row) => row.kind)).toEqual([
		'total',
		'paid',
		'balance',
		'damageCharged',
		'depositAgreed',
		'depositReceived'
	]);
	expect(money.rows[3]).toEqual({
		kind: 'damageCharged',
		label: 'Cobrado por novedades',
		amount: 30000,
		isStrong: false
	});
	expect(money.rows[2].amount).toBe(590000);
	expect(money.concepts.DAMAGE_CHARGE.refusal).toBeNull();
});

test('a damage charge kept from the deposit reads the charge and the deposit it lowered', () => {
	const money = buildMoneyStatement({
		...figures,
		depositHeld: 170000,
		damageCharged: 30000,
		hasIncident: true
	});
	expect(money.rows.slice(3).map((row) => [row.kind, row.amount])).toEqual([
		['damageCharged', 30000],
		['depositAgreed', 200000],
		['depositReceived', 170000]
	]);
	expect(money.concepts.DAMAGE_CHARGE.sources?.DEPOSIT).toEqual({
		cap: 170000,
		message: 'Supera el depósito recibido ($170.000). Cobra el resto con «Dinero nuevo».'
	});
	expect(money.concepts.SECURITY_DEPOSIT.pending).toBe(0);
});

test('a deposit received and then returned in full is not pending again', () => {
	const money = buildMoneyStatement({ ...figures, depositHeld: 0 });
	expect(money.concepts.SECURITY_DEPOSIT.pending).toBe(0);
	expect(money.rows.at(-1)).toMatchObject({ kind: 'depositReceived', amount: 0 });
	expect(money.concepts.DEPOSIT_REFUND).toMatchObject({ pending: 0, limit: 0 });
});

test('a deposit kept in whole by a damage charge is not pending again', () => {
	const money = buildMoneyStatement({
		...figures,
		depositHeld: 0,
		damageCharged: 200000,
		hasIncident: true
	});
	expect(money.concepts.SECURITY_DEPOSIT.pending).toBe(0);
	expect(money.concepts.DAMAGE_CHARGE.sources?.DEPOSIT?.cap).toBe(0);
});

test('a deposit never received, or partly received, is pending for the rest', () => {
	const never = buildMoneyStatement({ ...figures, depositHeld: 0, depositReceived: 0 });
	expect(never.concepts.SECURITY_DEPOSIT.pending).toBe(200000);
	const part = buildMoneyStatement({ ...figures, depositHeld: 0, depositReceived: 80000 });
	expect(part.concepts.SECURITY_DEPOSIT.pending).toBe(120000);
});

test('the agreed deposit raised after a return asks only for the difference', () => {
	const money = buildMoneyStatement({ ...figures, depositAgreed: 250000, depositHeld: 0 });
	expect(money.concepts.SECURITY_DEPOSIT.pending).toBe(50000);
});

test('an offset of a received deposit makes that part pending again', () => {
	const money = buildMoneyStatement({ ...figures, depositHeld: 150000, depositReceived: 150000 });
	expect(money.concepts.SECURITY_DEPOSIT.pending).toBe(50000);
	expect(money.rows.at(-1)).toMatchObject({ kind: 'depositReceived', amount: 150000 });
});

test('a cancelled order with its deposit returned reads «A favor del cliente» from what is held', () => {
	const money = buildMoneyStatement({ ...figures, status: 'CANCELLED', depositHeld: 0 });
	expect(money.rows[2]).toMatchObject({ kind: 'owedToClient', amount: 590000 });
	expect(money.concepts.SECURITY_DEPOSIT.pending).toBe(0);
});

test('Por cobrar is the Saldo plus the deposit agreed and not received; the deposit to return is what is held', () => {
	const money = buildMoneyStatement({ ...figures, depositReceived: 50000, depositHeld: 50000 });
	expect(money.toCollect).toBe(590000 + 150000);
	expect(money.depositToReturn).toBe(50000);
});

test('a paid order with its deposit in has nothing to collect', () => {
	const money = buildMoneyStatement({ ...figures, netInstallments: 1180000 });
	expect(money.toCollect).toBe(0);
	expect(money.depositToReturn).toBe(200000);
});

test('a refunded deposit leaves the received less the refunded to return', () => {
	expect(buildMoneyStatement({ ...figures, depositHeld: 80000 }).depositToReturn).toBe(80000);
});

test("a billed order's Por cobrar is its pending deposit alone, never the Saldo; 0 once cancelled", () => {
	const billed = { ...figures, receivableId: 4794, depositHeld: 50000, depositReceived: 50000 };
	expect(buildMoneyStatement(billed).toCollect).toBe(150000);
	expect(buildMoneyStatement(billed).depositToReturn).toBe(50000);
	expect(buildMoneyStatement({ ...billed, depositReceived: 200000 }).toCollect).toBe(0);
	expect(buildMoneyStatement({ ...billed, status: 'CANCELLED' }).toCollect).toBe(0);
});

test('a cancelled order has nothing to collect', () => {
	expect(buildMoneyStatement({ ...figures, status: 'CANCELLED' }).toCollect).toBe(0);
});
