import { resolve } from '$app/paths';
import { getSafeVolver } from '#lib/navigation.ts';
import type { CollectConcept } from '#lib/payment-offer.ts';
import { holdsAnyRole, POLICIES, type Role } from '#lib/roles.ts';

const CAJA_DETAIL = /^\/caja\/\d+$/;

function isDetailWithOrigin(volver: string, detail: string): boolean {
	const [path, search = ''] = volver.split('?');
	const params = new URLSearchParams(search);
	return (
		detail === path &&
		1 === [...params].length &&
		params.has('volver') &&
		'' !== getSafeVolver(params.get('volver'), '')
	);
}

function isCajaDetail(href: string): boolean {
	return CAJA_DETAIL.test(href);
}

export function keptDespachos(volver: string, despachos: string): string | null {
	const [path, search = ''] = volver.split('?');
	if (despachos !== path || search.includes('#')) {
		return null;
	}
	const kept = new URLSearchParams(search);
	kept.delete('pago');
	return 0 === [...kept].length ? despachos : `${despachos}?${kept}`;
}

export function getReturnHref(
	volver: string | null,
	{ orderId, roles }: { orderId: number; roles: readonly Role[] }
): string {
	const id = String(orderId);
	const pedidos = resolve('/(app)/pedidos/[id]', { id });
	const despachos = resolve('/(app)/despachos/[id]', { id });
	if (null !== volver) {
		if (pedidos === volver || isDetailWithOrigin(volver, pedidos) || isCajaDetail(volver)) {
			return volver;
		}
		const kept = keptDespachos(volver, despachos);
		if (null !== kept) {
			return kept;
		}
	}
	return holdsAnyRole(roles, POLICIES.orders) ? pedidos : despachos;
}

export function withPayment(href: string, movementId: number): string {
	const [path, search = ''] = href.split('?');
	const query = new URLSearchParams(search);
	query.set('pago', String(movementId));
	return `${path}?${query}`;
}

export function getReceivableReturnHref(receivableId: number): string {
	return resolve('/(app)/cuentas-de-cobro/[id]', { id: String(receivableId) });
}

export function getPayrollReturnHref(runId: number): string {
	return resolve('/(app)/nomina/[id]', { id: String(runId) });
}

const COLLECT_SLUGS: Record<CollectConcept, string> = {
	INSTALLMENT: 'saldo',
	SECURITY_DEPOSIT: 'deposito'
};

export function collectConceptOf(slug: string | null): CollectConcept | null {
	const found = Object.entries(COLLECT_SLUGS).find(([, each]) => each === slug);
	return undefined === found ? null : (found[0] as CollectConcept);
}

export function getCollectNextHref(
	orderId: number,
	concept: CollectConcept,
	volver: string
): string {
	const query = new URLSearchParams({
		pedido: String(orderId),
		cobrar: COLLECT_SLUGS[concept],
		volver
	});
	return `${resolve('/(app)/pagos')}?${query}`;
}
