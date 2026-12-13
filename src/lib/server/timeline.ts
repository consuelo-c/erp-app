import { POLICIES } from '$lib/roles';
import { hasAnyRole, type Actor } from './actor';

export type TimelineEvent = { action: string };

const STATUS_ACTIONS = ['STATUS_CHANGED', 'STATUS_CORRECTED', 'CANCELLED'];

function canSeeOrderEdits(actor: Actor): boolean {
	return hasAnyRole(actor, POLICIES.fullTimeline);
}

export function filterTimelineForActor<T extends TimelineEvent>(events: T[], actor: Actor): T[] {
	if (canSeeOrderEdits(actor)) {
		return events;
	}
	return events.filter((event) => STATUS_ACTIONS.includes(event.action));
}
