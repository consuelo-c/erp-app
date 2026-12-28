import { z } from 'zod';
import { toClockTime } from '#lib/datetime.ts';

const HOUR_MESSAGE = 'Escribe la hora, de 1 a 12';
const MINUTE_MESSAGE = 'Escribe los minutos, de 0 a 59';

export const dialTimeShape = {
	hour: z.coerce
		.number({ error: HOUR_MESSAGE })
		.int(HOUR_MESSAGE)
		.min(1, HOUR_MESSAGE)
		.max(12, HOUR_MESSAGE),
	minute: z.coerce
		.number({ error: MINUTE_MESSAGE })
		.int(MINUTE_MESSAGE)
		.min(0, MINUTE_MESSAGE)
		.max(59, MINUTE_MESSAGE),
	period: z.enum(['am', 'pm'], 'Escoge a.m. o p.m.')
};

export function typedClockTime(typed: {
	hour: string;
	minute: string;
	period: 'am' | 'pm' | '';
}): string | null {
	const { hour, minute, period } = typed;
	if ('' === hour.trim()) {
		return '' === minute.trim() && '' === period ? null : `:${minute}`;
	}
	const parsed = z.object(dialTimeShape).safeParse({ hour, minute: minute.trim() || '0', period });
	return parsed.success ? toClockTime(parsed.data) : `${hour}:${minute}`;
}
