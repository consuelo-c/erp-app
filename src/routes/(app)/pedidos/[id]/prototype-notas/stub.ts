import { formatInstant } from '$lib/datetime';

// PROTOTYPE (#831), throwaway, never merged: notas in memory. `?notas=0|3|12` picks the thread.
export interface StubNota {
	id: number;
	author: string;
	// Minutes ago, so «editable for 72 hours» reads off one number.
	ago: number;
	text: string;
	editedAgo?: number;
}

export const ME = 'Mario Yepes';
export const WINDOW = 72 * 60;

export const OBSERVACIONES =
	'Por favor tener a alguien en la portería para recibir. El montaje se hace en el segundo piso, no hay ascensor.';

const ALL: StubNota[] = [
	{
		id: 12,
		author: ME,
		ago: 25,
		text: 'El cliente llamó: quiere 10 sillas más. Le dije que lo confirmo mañana.'
	},
	{
		id: 11,
		author: 'Carlos Ruiz',
		ago: 190,
		text: 'Entregado. El portero no dejó subir el camión, se cargó todo por la escalera. Faltó una mesa redonda, se lleva mañana.'
	},
	{
		id: 10,
		author: 'Ana Gómez',
		ago: 60 * 20,
		text: 'Separado completo. Los manteles blancos van en la caja azul.',
		editedAgo: 60 * 19
	},
	{ id: 9, author: ME, ago: 60 * 50, text: 'Pagó el anticipo por Nequi, falta el saldo.' },
	{
		id: 8,
		author: 'admin',
		ago: 60 * 24 * 4,
		text: 'Cliente frecuente, darle prioridad si hay que cambiar el horario.'
	},
	{
		id: 7,
		author: 'Ana Gómez',
		ago: 60 * 24 * 5,
		text: 'Revisar que las copas vayan sin despicar.'
	},
	{
		id: 6,
		author: ME,
		ago: 60 * 24 * 6,
		text: 'Pidió factura a nombre de la empresa (NIT en el contacto).'
	},
	{
		id: 5,
		author: 'Carlos Ruiz',
		ago: 60 * 24 * 6 + 30,
		text: 'La dirección es la casa de atrás, entrar por la calle 10.'
	},
	{
		id: 4,
		author: 'Luisa Pérez',
		ago: 60 * 24 * 7,
		text: 'Cambió la hora de entrega a las 9 a. m.'
	},
	{ id: 3, author: 'admin', ago: 60 * 24 * 8, text: 'Descuento aprobado por Consuelo.' },
	{ id: 2, author: 'Luisa Pérez', ago: 60 * 24 * 9, text: 'Llamar el viernes para confirmar.' },
	{ id: 1, author: 'Luisa Pérez', ago: 60 * 24 * 10, text: 'Viene recomendado por la Sra. Marta.' }
];

export function stubNotas(count: number): StubNota[] {
	return ALL.slice(0, count);
}

export function canChange(nota: StubNota): boolean {
	return ME === nota.author && nota.ago < WINDOW;
}

// The real meta line: Bogotá's instant, through datetime.ts.
export function stamp(ago: number): string {
	return formatInstant(Math.floor(Date.now() / 1000) - ago * 60);
}
