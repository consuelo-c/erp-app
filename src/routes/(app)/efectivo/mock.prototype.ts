// PROTOTYPE: mock rows for the /efectivo listing (#1402), throwaway.
export type Role = 'conductor' | 'vendedor' | 'gerente';

export interface Row {
	id: number;
	kind: 'entrega' | 'cuadre';
	date: string;
	from: string;
	to: string | null; // null on an entrega = «Caja»
	amount: number;
	deposits: number | null; // null on a cuadre
	note: string;
	orders: number[];
	recordedBy: string;
	recordedAt: string;
	expected?: number; // cuadre: «Tiene»
	counted?: number; // cuadre: what was counted
}

export const ME: Record<Role, string> = {
	conductor: 'Andrés Restrepo',
	vendedor: 'Laura Gómez',
	gerente: 'Consuelo Cárdenas'
};

export const PEOPLE = ['Andrés Restrepo', 'Laura Gómez', 'Julián Mora', 'Consuelo Cárdenas'];

export const ROWS: Row[] = [
	{ id: 15, kind: 'entrega', date: '2026-10-14', from: 'Andrés Restrepo', to: 'Laura Gómez', amount: 480000, deposits: 0, note: 'Pedidos del martes', orders: [], recordedBy: 'Laura Gómez', recordedAt: '14 oct 2026, 5:10 p. m.' },
	{ id: 14, kind: 'cuadre', date: '2026-10-14', from: 'Julián Mora', to: null, amount: 0, deposits: null, note: '', orders: [], recordedBy: 'Consuelo Cárdenas', recordedAt: '14 oct 2026, 4:02 p. m.', expected: 350000, counted: 320000 },
	{ id: 13, kind: 'entrega', date: '2026-10-13', from: 'Julián Mora', to: 'Consuelo Cárdenas', amount: 1250000, deposits: 0, note: '', orders: [], recordedBy: 'Consuelo Cárdenas', recordedAt: '13 oct 2026, 6:45 p. m.' },
	{ id: 12, kind: 'entrega', date: '2026-10-12', from: 'Laura Gómez', to: 'Consuelo Cárdenas', amount: 900000, deposits: 0, note: 'Incluye el saldo del evento de Envigado', orders: [], recordedBy: 'Consuelo Cárdenas', recordedAt: '12 oct 2026, 3:30 p. m.' },
	{ id: 11, kind: 'entrega', date: '2026-10-09', from: 'Andrés Restrepo', to: null, amount: 310000, deposits: 150000, note: 'Entrega antigua, sin quien recibe', orders: [601, 604], recordedBy: 'Administrador', recordedAt: '9 oct 2026, 7:00 p. m.' },
	{ id: 10, kind: 'cuadre', date: '2026-10-08', from: 'Andrés Restrepo', to: null, amount: 0, deposits: null, note: 'Conteo de fin de semana', orders: [], recordedBy: 'Laura Gómez', recordedAt: '8 oct 2026, 8:15 a. m.', expected: 310000, counted: 310000 },
	{ id: 9, kind: 'entrega', date: '2026-10-07', from: 'Julián Mora', to: 'Laura Gómez', amount: 220000, deposits: 0, note: '', orders: [], recordedBy: 'Laura Gómez', recordedAt: '7 oct 2026, 1:20 p. m.' },
	{ id: 8, kind: 'entrega', date: '2026-10-06', from: 'Laura Gómez', to: null, amount: 540000, deposits: 200000, note: '', orders: [588, 590, 593], recordedBy: 'Administrador', recordedAt: '6 oct 2026, 6:00 p. m.' },
	{ id: 7, kind: 'entrega', date: '2026-10-05', from: 'Andrés Restrepo', to: 'Laura Gómez', amount: 150000, deposits: 0, note: '', orders: [], recordedBy: 'Laura Gómez', recordedAt: '5 oct 2026, 5:55 p. m.' },
	{ id: 6, kind: 'entrega', date: '2026-10-02', from: 'Julián Mora', to: null, amount: 760000, deposits: 0, note: '', orders: [], recordedBy: 'Administrador', recordedAt: '2 oct 2026, 7:30 p. m.' },
	{ id: 5, kind: 'cuadre', date: '2026-10-01', from: 'Laura Gómez', to: null, amount: 0, deposits: null, note: 'Cuadre de inicio de mes', orders: [], recordedBy: 'Consuelo Cárdenas', recordedAt: '1 oct 2026, 9:00 a. m.', expected: 120000, counted: 135000 },
	{ id: 4, kind: 'entrega', date: '2026-09-30', from: 'Laura Gómez', to: 'Consuelo Cárdenas', amount: 1100000, deposits: 0, note: '', orders: [], recordedBy: 'Consuelo Cárdenas', recordedAt: '30 sep 2026, 6:10 p. m.' },
	{ id: 3, kind: 'entrega', date: '2026-09-29', from: 'Andrés Restrepo', to: null, amount: 275000, deposits: 90000, note: '', orders: [571], recordedBy: 'Administrador', recordedAt: '29 sep 2026, 6:40 p. m.' },
	{ id: 2, kind: 'entrega', date: '2026-09-28', from: 'Julián Mora', to: 'Consuelo Cárdenas', amount: 430000, deposits: 0, note: '', orders: [], recordedBy: 'Consuelo Cárdenas', recordedAt: '28 sep 2026, 5:00 p. m.' },
	{ id: 1, kind: 'entrega', date: '2026-09-26', from: 'Andrés Restrepo', to: 'Consuelo Cárdenas', amount: 600000, deposits: 0, note: '', orders: [], recordedBy: 'Consuelo Cárdenas', recordedAt: '26 sep 2026, 4:20 p. m.' }
];

export const DEPOSITS_TO_RETURN = 1840000;

export const receiver = (row: Row) => (row.to ?? 'Caja');
export const total = (row: Row) => (row.deposits === null ? null : row.amount + row.deposits);
