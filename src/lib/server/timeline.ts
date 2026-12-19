import { POLICIES } from '#lib/roles.ts';
import { hasAnyRole, type Actor } from './actor';

export type TimelineEvent = { action: string };

const LIMITED_ACTIONS = ['STATUS_CHANGED', 'STATUS_CORRECTED', 'CANCELLED', 'RESCHEDULED'];

export function canSeeOrderEdits(actor: Actor): boolean {
	return hasAnyRole(actor, POLICIES.fullTimeline);
}

export function filterTimelineForActor<T extends TimelineEvent>(events: T[], actor: Actor): T[] {
	if (canSeeOrderEdits(actor)) {
		return events;
	}
	return events.filter((event) => LIMITED_ACTIONS.includes(event.action));
}
