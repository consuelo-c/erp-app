import { resolve } from '$app/paths';
import type { CashStatement } from '$lib/server/services/cash-handovers';

/**
 * Where a statement's «Registrar entrega» opens: the one form, returning to the statement and
 * starting on its person, unless it's the actor's own, who is never their own «De».
 */
export function getRecordHref({ employeeId, isOwn }: CashStatement): string {
	const persona = String(employeeId);
	const search = new URLSearchParams(
		isOwn ? { volver: persona } : { de: persona, volver: persona }
	);
	return `${resolve('/(app)/efectivo/entrega')}?${search}`;
}
