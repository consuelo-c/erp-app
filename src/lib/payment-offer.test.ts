import { expect, test } from 'vitest';
import type { Role } from './roles';
import {
	checkPosted,
	collectModes,
	nextCollectConcept,
	paymentOffer,
	remainingToCollect,
	receivablePaymentOffer,
	type ModeOffer,
	type OrderPaymentTarget,
	type OfferedMode,
	type PaymentOffer
} from './payment-offer';
import { buildMoneyStatement, type MoneyFigures } from './server/services/order-money';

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

function modesOf(offer: PaymentOffer): OfferedMode[] {
	return offer.ok ? offer.modes.map(({ mode }) => mode) : [];
}

function modeOf(offer: PaymentOffer, mode: OfferedMode): ModeOffer {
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

const BILLED_MESSAGE = 'El pago va en la cuenta de cobro Nº 12.';

test('a billed order offers its deposit and Cobrar novedad, never Pago nor Otro concepto', () => {
	const billed = target('OUT_FOR_PICKUP', {
		depositReceived: 150_000,
		depositHeld: 150_000,
		receivableId: 12,
		hasIncident: true,
		hasCarrier: true
	});
	for (const actor of [ADMIN, MANAGER, SALES, DRIVER]) {
		const offer = paymentOffer(actor, billed);
		expect(modesOf(offer)).toEqual(['SECURITY_DEPOSIT', 'REFUND', 'CHARGE_INCIDENT']);
		expect(modeOf(offer, 'SECURITY_DEPOSIT').limit).toBe(50_000);
		expect(modeOf(offer, 'REFUND').limit).toBe(150_000);
		expect(modeOf(offer, 'CHARGE_INCIDENT').retainCap).toBe(150_000);
		expect(offer).toMatchObject({
			unavailable: { INSTALLMENT: BILLED_MESSAGE, OTHER: BILLED_MESSAGE }
		});
	}
});

test('a billed order links the cuenta only for the roles in receivables, with modes or without', () => {
	const open = target('DELIVERED', { receivableId: 12 });
	const nothing = target('DELIVERED', { receivableId: 12, depositAgreed: 0 });
	for (const actor of [ADMIN, MANAGER, SALES]) {
		expect(paymentOffer(actor, open)).toMatchObject({ ok: true, receivableLink: 12 });
		expect(paymentOffer(actor, nothing)).toEqual({
			ok: false,
			message: BILLED_MESSAGE,
			receivableLink: 12
		});
	}
	expect(paymentOffer(DRIVER, open)).toMatchObject({ ok: true, receivableLink: null });
	expect(paymentOffer(DRIVER, nothing)).toEqual({
		ok: false,
		message: BILLED_MESSAGE,
		receivableLink: null
	});
	expect(paymentOffer(SALES, target('DELIVERED'))).toMatchObject({ receivableLink: null });
});

test('a Driver takes the deposit of a billed order only on the road, reading the cuenta refusal off it', () => {
	const offerAt = (status: OrderPaymentTarget['status']) =>
		paymentOffer(DRIVER, target(status, { receivableId: 12 }));
	for (const status of ['OUT_FOR_DELIVERY', 'DELIVERED', 'OUT_FOR_PICKUP'] as const) {
		expect(modesOf(offerAt(status))).toEqual(['SECURITY_DEPOSIT']);
	}
	for (const status of ['CONFIRMED', 'PICKED', 'COMPLETED', 'CANCELLED'] as const) {
		expect(offerAt(status)).toEqual({ ok: false, message: BILLED_MESSAGE, receivableLink: null });
	}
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
	expect(modesOf(offer)).toEqual(isOnTheRoad ? ['INSTALLMENT', 'SECURITY_DEPOSIT'] : []);
	if (!isOnTheRoad) {
		expect(offer).toMatchObject({
			ok: false,
			message: 'Se registra solo con el pedido en ruta de entrega, entregado o en ruta de recogida.'
		});
	}
});

test('the office collects in any status with something pending, a cancelled order included', () => {
	for (const status of ['CONFIRMED', 'PICKED', 'DELIVERED', 'COMPLETED'] as const) {
		for (const actor of [ADMIN, MANAGER, SALES]) {
			expect(modesOf(paymentOffer(actor, target(status)))).toEqual(
				expect.arrayContaining(['INSTALLMENT', 'SECURITY_DEPOSIT'])
			);
		}
	}
	expect(modesOf(paymentOffer(SALES, target('CANCELLED')))).toEqual([
		'INSTALLMENT',
		'SECURITY_DEPOSIT'
	]);
});

test('Pago and Depósito de garantía are each offered only while they have something pending', () => {
	const both = modesOf(paymentOffer(SALES, target('DELIVERED')));
	expect(both.slice(0, 2)).toEqual(['INSTALLMENT', 'SECURITY_DEPOSIT']);
	const depositIn = target('DELIVERED', { depositReceived: 200_000, depositHeld: 200_000 });
	expect(modesOf(paymentOffer(SALES, depositIn))).toEqual(['INSTALLMENT', 'REFUND']);
	const paid = target('DELIVERED', { netInstallments: 1_000_000 });
	expect(modesOf(paymentOffer(SALES, paid))).toEqual(['SECURITY_DEPOSIT']);
	expect(modesOf(paymentOffer(DRIVER, paid))).toEqual(['SECURITY_DEPOSIT']);
	const nothing = target('DELIVERED', { netInstallments: 1_000_000, depositAgreed: 0 });
	expect(paymentOffer(DRIVER, nothing)).toMatchObject({ ok: false });
	expect(paymentOffer(SALES, nothing)).toMatchObject({ ok: false });
});

test('Pago is limited to the Saldo and Depósito to the pending deposit', () => {
	const offer = paymentOffer(DRIVER, target('DELIVERED', { netInstallments: 150_000 }));
	expect(modeOf(offer, 'INSTALLMENT')).toMatchObject({
		limit: 850_000,
		limitMessage: 'Supera el saldo del pedido ($850.000).'
	});
	expect(modeOf(offer, 'SECURITY_DEPOSIT')).toMatchObject({
		limit: 200_000,
		limitMessage: 'Supera el depósito pendiente ($200.000).'
	});
	expect(modeOf(offer, 'INSTALLMENT')).not.toHaveProperty('owed');
});

test('methods: a Driver gets Efectivo and Transferencia, the office adds Otro', () => {
	const road = target('DELIVERED');
	expect(modeOf(paymentOffer(DRIVER, road), 'INSTALLMENT').methods).toEqual(['CASH', 'TRANSFER']);
	for (const actor of [ADMIN, MANAGER, SALES]) {
		expect(modeOf(paymentOffer(actor, road), 'INSTALLMENT').methods).toEqual([
			'CASH',
			'TRANSFER',
			'OTHER'
		]);
	}
});

test('future dates follow the role: only Manager and Admin may post one', () => {
	const road = target('DELIVERED');
	const allowed = (actor: { roles: Role[] }) =>
		modeOf(paymentOffer(actor, road), 'INSTALLMENT').isFutureDateAllowed;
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
	expect(modesOf(paymentOffer(SALES, target('CONFIRMED')))).not.toContain('OTHER');
	expect(otherOf(MANAGER, target('CONFIRMED'))).toEqual(['INSTALLMENT_REFUND']);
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
		mode: 'INSTALLMENT',
		amount: 100_000,
		method: 'CASH',
		isRetained: false,
		date: '2026-08-01',
		today: '2026-08-01'
	} as const;
	expect(checkPosted(offer, posted)).toBeNull();
	expect(checkPosted(offer, { ...posted, amount: 1_000_001 })).toEqual({
		message: 'Supera el saldo del pedido ($1.000.000).',
		field: 'amount'
	});
	expect(checkPosted(offer, { ...posted, mode: 'SECURITY_DEPOSIT', amount: 200_001 })).toEqual({
		message: 'Supera el depósito pendiente ($200.000).',
		field: 'amount'
	});
	expect(checkPosted(offer, { ...posted, mode: 'SECURITY_DEPOSIT', amount: 200_000 })).toBeNull();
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

test('a cuenta de cobro has its own mode: Pago only, the whole balance, deposit 0', () => {
	const offer = receivablePaymentOffer(SALES, { id: 3, balance: 400_000, refusal: null });
	expect(modesOf(offer)).toEqual(['RECEIVABLE']);
	expect(modeOf(offer, 'RECEIVABLE')).toMatchObject({
		limit: 400_000,
		limitMessage: 'La cuenta de cobro se paga completa: $400.000.'
	});
});

test('Cobrar takes the Saldo first, then the Depósito, each one only while pending', () => {
	const both = paymentOffer(DRIVER, target('DELIVERED'));
	expect(collectModes(both).map(({ mode }) => mode)).toEqual(['INSTALLMENT', 'SECURITY_DEPOSIT']);
	const depositOnly = paymentOffer(DRIVER, target('DELIVERED', { netInstallments: 1_000_000 }));
	expect(collectModes(depositOnly).map(({ mode }) => mode)).toEqual(['SECURITY_DEPOSIT']);
	const billed = paymentOffer(SALES, target('DELIVERED', { receivableId: 12 }));
	expect(collectModes(billed).map(({ mode }) => mode)).toEqual(['SECURITY_DEPOSIT']);
	expect(collectModes(paymentOffer(WAREHOUSE, target('DELIVERED')))).toEqual([]);
});

test('after a Cobrar save the other concept comes next while it is still pending', () => {
	const both = paymentOffer(DRIVER, target('DELIVERED', { netInstallments: 400_000 }));
	expect(nextCollectConcept(both, 'INSTALLMENT')).toBe('SECURITY_DEPOSIT');
	expect(nextCollectConcept(both, 'SECURITY_DEPOSIT')).toBe('INSTALLMENT');
	expect(nextCollectConcept(both, 'REFUND')).toBeNull();
	const depositIn = paymentOffer(DRIVER, target('DELIVERED', held));
	expect(nextCollectConcept(depositIn, 'SECURITY_DEPOSIT')).toBe('INSTALLMENT');
	expect(nextCollectConcept(depositIn, 'INSTALLMENT')).toBeNull();
});

test('«Queda por cobrar» names the other concept still pending, and nothing with one left', () => {
	const modes = collectModes(paymentOffer(DRIVER, target('DELIVERED')));
	expect(remainingToCollect(modes, 'INSTALLMENT')).toBe('Queda por cobrar: depósito $200.000');
	expect(remainingToCollect(modes, 'SECURITY_DEPOSIT')).toBe('Queda por cobrar: saldo $1.000.000');
	expect(remainingToCollect(modes.slice(1), 'SECURITY_DEPOSIT')).toBeNull();
});
