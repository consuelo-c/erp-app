import type { MenuAction } from '#lib/components/ActionMenu.svelte';

export const ROLE_REFUSED = 'Tu rol no permite hacerlo';
export const OFFLINE_REASON = 'Sin conexión.';

export function allowedAction(
	action: MenuAction,
	refusal: string | null,
	{ showRefused = false }: { showRefused?: boolean } = {}
): MenuAction | false {
	if (null === refusal) {
		return action;
	}
	return ROLE_REFUSED !== refusal || showRefused
		? { ...action, disabled: true, reason: refusal }
		: false;
}
