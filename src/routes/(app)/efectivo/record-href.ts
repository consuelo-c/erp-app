import { resolve } from '$app/paths';
import type { CashStatement } from '#lib/server/services/cash-handovers.ts';

export function getRecordHref({ employeeId, isOwn }: CashStatement): string {
	const persona = String(employeeId);
	const search = new URLSearchParams(
		isOwn ? { volver: persona } : { de: persona, volver: persona }
	);
	return `${resolve('/(app)/efectivo/entrega')}?${search}`;
}
