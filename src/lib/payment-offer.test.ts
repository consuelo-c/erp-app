import { expect, test } from 'vitest';
import type { Role } from './roles';
import {
	checkPosted,
	collectedHint,
	paymentOffer,
	splitCollected,
	type ModeOffer,
	type OrderPaymentTarget,
	type PaymentMode,
	type PaymentOffer
} from './payment-offer';
import { buildMoneyStatement, type MoneyFigures } from './server/services/order-money';

const owed = { installment: 850_000, deposit: 200_000 };

test('the amount fills the Saldo first, then the deposit', () => {
	expect(splitCollected(1_050_000, owed)).toEqual({ installment: 850_000, deposit: 200_000 });
	expect(splitCollected(500_000, owed)).toEqual({ installment: 500_000, deposit: 0 });
	expect(splitCollected(900_000, owed)).toEqual({ installment: 850_000, deposit: 50_000 });
	expect(splitCollected(120_000, { installment: 0, deposit: 200_000 })).toEqual({
		installment: 0,
		deposit: 120_000
	});
});

test('the hint names each part that is written, or nothing for no amount', () => {
	expect(collectedHint({ installment: 850_000, deposit: 200_000 })).toBe(
		'Se registra: Pago $850.000 + Depósito $200.000'
	);
	expect(collectedHint({ installment: 500_000, deposit: 0 })).toBe('Se registra: Pago $500.000');
	expect(collectedHint({ installment: 0, deposit: 50_000 })).toBe('Se registra: Depósito $50.000');
	expect(collectedHint({ installment: 0, deposit: 0 })).toBeNull();
});

function target(
	status: OrderPaymentTarget['status'],
	figures: Partial<MoneyFigures> & { hasCarrier?: boolean } = {}
): OrderPaymentTarget {
	const { hasCarrier = false, ...money } = figures;
	const all: MoneyFigures = {
		orderTotal: 1_000_000,
		netInstallments: 0,
		depositAgreed: 200_000,
		depositHeld: 0,
		depositReceived: 0,
		damageCharged: 0,
		status,
		receivableId: null,
		hasIncident: false,
		...money
	};
	return {
		id: 7,
		status,
		receivableId: all.receivableId,
		hasIncident: all.hasIncident,
		hasCarrier,
		money: buildMoneyStatement(all)
	};
}

const DRIVER = { roles: ['DRIVER'] as Role[] };
const SALES = { roles: ['SALES'] as Role[] };
const MANAGER = { roles: ['MANAGER'] as Role[] };
const ADMIN = { roles: ['ADMIN'] as Role[] };
const WAREHOUSE = { roles: ['WAREHOUSE'] as Role[] };

function modesOf(offer: PaymentOffer): PaymentMode[] {
	return offer.ok ? offer.modes.map(({ mode }) => mode) : [];
}

function modeOf(offer: PaymentOffer, mode: PaymentMode): ModeOffer {
	const found = offer.ok ? offer.modes.find((each) => each.mode === mode) : undefined;
	if (undefined === found) {
		throw new Error(`No ${mode} offered`);
	}
	return found;
}

const held = { depositReceived: 200_000, depositHeld: 200_000 };

test('a missing order or a role that never records is refused first', () => {
	expect(paymentOffer(SALES, null)).toMatchObject({ ok: false, message: 'Ese pedido no existe.' });
	expect(paymentOffer(WAREHOUSE, target('DELIVERED'))).toMatchObject({
		ok: false,
		message: 'Tu rol no permite hacerlo'
	});
});

test('a billed order refuses every mode first, linking the cuenta only for the roles in receivables', () => {
	const billed = target('OUT_FOR_PICKUP', { ...held, receivableId: 12, hasIncident: true });
	const message = 'El pago va en la cuenta de cobro Nº 12.';
	for (const actor of [ADMIN, MANAGER, SALES]) {
		expect(paymentOffer(actor, billed)).toEqual({ ok: false, message, receivableLink: 12 });
	}
	expect(paymentOffer(DRIVER, billed)).toEqual({ ok: false, message, receivableLink: null });
});

test.each([
	['CONFIRMED', false],
	['PICKED', false],
	['OUT_FOR_DELIVERY', true],
	['DELIVERED', true],
	['OUT_FOR_PICKUP', true],
	['COMPLETED', false],
	['CANCELLED', false]
] as const)('a Driver on a %s order may collect: %s', (status, isOnTheRoad) => {
	const offer = paymentOffer(DRIVER, target(status));
	expect(modesOf(offer)).toEqual(isOnTheRoad ? ['COLLECT'] : []);
	if (!isOnTheRoad) {
		expect(offer).toMatchObject({
			ok: false,
			message: 'Se registra solo con el pedido en ruta de entrega, entregado o en ruta de recogida.'
		});
	}
});

test('the office collects in any status with something owed, never on a cancelled order', () => {
	for (const status of ['CONFIRMED', 'PICKED', 'DELIVERED', 'COMPLETED'] as const) {
		for (const actor of [ADMIN, MANAGER, SALES]) {
			expect(modesOf(paymentOffer(actor, target(status)))).toContain('COLLECT');
		}
	}
	expect(modesOf(paymentOffer(SALES, target('CANCELLED')))).not.toContain('COLLECT');
});

test('Cobrar limits the amount to Por cobrar and says how it splits, balance first', () => {
	const offer = paymentOffer(DRIVER, target('DELIVERED', { netInstallments: 150_000 }));
	const collect = modeOf(offer, 'COLLECT');
	expect(collect).toMatchObject({
		limit: 1_050_000,
		limitMessage: 'Supera lo que hay por cobrar ($1.050.000).',
		owed: { installment: 850_000, deposit: 200_000 }
	});
	expect(collectedHint(splitCollected(900_000, collect.owed!))).toBe(
		'Se registra: Pago $850.000 + Depósito $50.000'
	);
});

test('methods: a Driver gets Efectivo and Transferencia, the office adds Otro', () => {
	const road = target('DELIVERED');
	expect(modeOf(paymentOffer(DRIVER, road), 'COLLECT').methods).toEqual(['CASH', 'TRANSFER']);
	for (const actor of [ADMIN, MANAGER, SALES]) {
		expect(modeOf(paymentOffer(actor, road), 'COLLECT').methods).toEqual([
			'CASH',
			'TRANSFER',
			'OTHER'
		]);
	}
});

test('future dates follow the role: only Manager and Admin may post one', () => {
	const road = target('DELIVERED');
	const allowed = (actor: { roles: Role[] }) =>
		modeOf(paymentOffer(actor, road), 'COLLECT').isFutureDateAllowed;
	expect([ADMIN, MANAGER, SALES, DRIVER].map(allowed)).toEqual([true, true, false, false]);
});

test('Devolver depósito is limited to the deposit in hand, a Driver only at pickup', () => {
	const atPickup = target('OUT_FOR_PICKUP', held);
	for (const actor of [DRIVER, ADMIN, MANAGER, SALES]) {
		expect(modeOf(paymentOffer(actor, atPickup), 'REFUND')).toMatchObject({
			limit: 200_000,
			limitMessage: 'Devuelve más del depósito recibido ($200.000).'
		});
	}
	const delivered = target('DELIVERED', held);
	expect(modesOf(paymentOffer(DRIVER, delivered))).not.toContain('REFUND');
	expect(modesOf(paymentOffer(SALES, delivered))).toContain('REFUND');
	expect(modesOf(paymentOffer(SALES, target('OUT_FOR_PICKUP')))).not.toContain('REFUND');
});

test('Cobrar novedad needs an active novedad, in the road window for a Driver', () => {
	const incident = { ...held, hasIncident: true };
	expect(modesOf(paymentOffer(SALES, target('CONFIRMED', held)))).not.toContain('CHARGE_INCIDENT');
	expect(modesOf(paymentOffer(SALES, target('CONFIRMED', incident)))).toContain('CHARGE_INCIDENT');
	expect(modesOf(paymentOffer(DRIVER, target('COMPLETED', incident)))).toEqual([]);
	for (const status of ['OUT_FOR_DELIVERY', 'DELIVERED', 'OUT_FOR_PICKUP'] as const) {
		expect(modesOf(paymentOffer(DRIVER, target(status, incident)))).toContain('CHARGE_INCIDENT');
	}
});

test('Cobrar novedad offers «Retener del depósito» only while a deposit is in hand', () => {
	const withDeposit = modeOf(
		paymentOffer(DRIVER, target('DELIVERED', { ...held, hasIncident: true })),
		'CHARGE_INCIDENT'
	);
	expect(withDeposit).toMatchObject({ sources: ['DEPOSIT', 'NEW'], retainCap: 200_000 });
	const without = modeOf(
		paymentOffer(DRIVER, target('DELIVERED', { hasIncident: true })),
		'CHARGE_INCIDENT'
	);
	expect(without).toMatchObject({ sources: ['NEW'], retainCap: 0 });
});

test('Otro concepto is for the office only, each concept under its own role and state', () => {
	const settled = { netInstallments: 1_000_000, depositAgreed: 0 };
	const otherOf = (actor: { roles: Role[] }, built: OrderPaymentTarget) =>
		modeOf(paymentOffer(actor, built), 'OTHER').concepts;
	expect(otherOf(SALES, target('CONFIRMED'))).toEqual(['INSTALLMENT', 'SECURITY_DEPOSIT']);
	expect(otherOf(MANAGER, target('CONFIRMED'))).toEqual([
		'INSTALLMENT',
		'SECURITY_DEPOSIT',
		'INSTALLMENT_REFUND'
	]);
	expect(otherOf(ADMIN, target('CONFIRMED', { hasCarrier: true }))).toContain('CARRIER_PAYMENT');
	expect(otherOf(MANAGER, target('CANCELLED'))).toContain('CANCELLATION_FEE');
	expect(otherOf(MANAGER, target('CONFIRMED'))).not.toContain('CANCELLATION_FEE');
	expect(otherOf(MANAGER, target('CONFIRMED', settled))).toEqual(['INSTALLMENT_REFUND']);
	expect(modesOf(paymentOffer(DRIVER, target('DELIVERED')))).not.toContain('OTHER');
	expect(modesOf(paymentOffer(SALES, target('CONFIRMED', settled)))).toEqual([]);
	expect(paymentOffer(SALES, target('CONFIRMED', settled))).toMatchObject({
		ok: false,
		message: 'Este pedido ya está pagado.'
	});
});

test('a mode that is not offered says why, for a forged post', () => {
	const offer = paymentOffer(SALES, target('CONFIRMED'));
	expect(offer.ok && offer.unavailable).toMatchObject({
		REFUND: 'No hay depósito por devolver.',
		CHARGE_INCIDENT: 'El cobro por novedad necesita una novedad activa en el pedido.'
	});
});

test('a posted payment is checked against the offer with the form’s own messages', () => {
	const offer = paymentOffer(DRIVER, target('DELIVERED'));
	if (!offer.ok) {
		throw new Error(offer.message);
	}
	const posted = {
		mode: 'COLLECT',
		amount: 100_000,
		method: 'CASH',
		isRetained: false,
		date: '2026-08-01',
		today: '2026-08-01'
	} as const;
	expect(checkPosted(offer, posted)).toBeNull();
	expect(checkPosted(offer, { ...posted, amount: 1_200_001 })).toEqual({
		message: 'Supera lo que hay por cobrar ($1.200.000).',
		field: 'amount'
	});
	expect(checkPosted(offer, { ...posted, method: 'OTHER' })).toEqual({
		message: 'Escoge «Efectivo» o «Transferencia»',
		field: 'payment_method'
	});
	expect(checkPosted(offer, { ...posted, date: '2026-08-02' })).toEqual({
		message: 'La fecha no puede ser futura',
		field: 'movement_date'
	});
	expect(checkPosted(offer, { ...posted, mode: 'REFUND' })).toEqual({
		message: 'Se registra solo con el pedido en ruta de recogida.',
		field: null
	});
});
