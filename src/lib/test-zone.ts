export const DEVICE_ZONES = ['UTC', 'America/Bogota', 'Asia/Tokyo'];

export async function inZone<T>(zone: string, run: () => T | Promise<T>): Promise<T> {
	const original = process.env.TZ;
	process.env.TZ = zone;
	try {
		return await run();
	} finally {
		if (undefined === original) {
			delete process.env.TZ;
		} else {
			process.env.TZ = original;
		}
	}
}
