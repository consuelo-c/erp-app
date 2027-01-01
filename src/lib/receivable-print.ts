export function isPartlyPaid(receivable: {
	paid: number;
	balance: number;
	isVoid: boolean;
}): boolean {
	return 0 < receivable.paid && 0 < receivable.balance && !receivable.isVoid;
}

export const PDF_FALLBACK_MESSAGE =
	'No se pudo crear el PDF. Intente de nuevo en unos segundos o use «Imprimir > Guardar como PDF».';

export function receivablePdfName(id: number | string): string {
	return `Cuenta de cobro Nº ${id}.pdf`;
}
