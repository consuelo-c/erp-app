import { expect, test } from 'vitest';
import { buildMoneyStatement, type DepositRefunder, type MoneyFigures } from './order-money';

// An order of $1.180.000 with a $200.000 deposit, half paid, its deposit received in full.
const figures: MoneyFigures = {
	orderTotal: 1180000,
	netInstallments: 590000,
	depositAgreed: 200000,
	depositHeld: 200000,
	damageCharged: 0,
	status: 'DELIVERED',
	receivableId: null,
	hasIncident: false,
	depositHolder: { kind: 'untracked' }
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
			refusal: null,
			cashRefusal: null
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
	const money = buildMoneyStatement({ ...figures, depositAgreed: 0, depositHeld: 0 });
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

test('a deposit partly refunded reads what is held, and what is still to receive is pending', () => {
	const money = buildMoneyStatement({ ...figures, depositHeld: 50000 });
	expect(money.rows.at(-1)).toEqual({
		kind: 'depositReceived',
		label: 'Depósito recibido',
		amount: 50000,
		isStrong: false
	});
	expect(money.concepts.SECURITY_DEPOSIT.pending).toBe(150000);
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
	expect(money.concepts.SECURITY_DEPOSIT.pending).toBe(30000);
});

test('a cash deposit held by someone is given back in cash only by them', () => {
	const held = {
		...figures,
		depositHolder: { kind: 'employee', employeeId: 4, name: 'Carlos Ospina' }
	} as const;
	const refusalFor = (refunder: DepositRefunder | null) =>
		buildMoneyStatement(held, refunder).concepts.DEPOSIT_REFUND.cashRefusal;
	expect(refusalFor({ employeeId: 4, isDrawer: false })).toBeNull();
	expect(refusalFor({ employeeId: 5, isDrawer: false })).toBe(
		'El depósito lo tiene Carlos Ospina: solo esa persona lo devuelve en efectivo.'
	);
	expect(refusalFor({ employeeId: null, isDrawer: true })).toBe(
		'El depósito lo tiene Carlos Ospina: solo esa persona lo devuelve en efectivo.'
	);
	expect(refusalFor(null)).toBeNull();
});

test('a cash deposit in the drawer is given back in cash only by the manager or admin; an untracked one by anyone', () => {
	const inDrawer = { ...figures, depositHolder: { kind: 'drawer' } } as const;
	const refusalFor = (holder: MoneyFigures, refunder: DepositRefunder) =>
		buildMoneyStatement(holder, refunder).concepts.DEPOSIT_REFUND.cashRefusal;
	expect(refusalFor(inDrawer, { employeeId: null, isDrawer: true })).toBeNull();
	expect(refusalFor(inDrawer, { employeeId: 4, isDrawer: false })).toBe(
		'El depósito está en la caja: solo el Gerente o el Administrador lo devuelve en efectivo.'
	);
	expect(refusalFor(figures, { employeeId: 4, isDrawer: false })).toBeNull();
});
