export const env = {} as Env;

export function useTestEnvironment(values: Partial<Env>): void {
	for (const key of Object.keys(env)) {
		delete (env as Record<string, unknown>)[key];
	}
	Object.assign(env, values);
}
