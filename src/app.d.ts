declare global {
	namespace App {
		interface Platform {
			env: Env;
			ctx: ExecutionContext;
			caches: CacheStorage;
			cf?: IncomingRequestCfProperties;
		}

		interface Locals {
			user: import('$lib/server/actor').Actor | null;
		}
	}

	// A Workers extension, missing under `vite dev` (Node). The DOM types SvelteKit loads shadow the
	// Workers declaration of SubtleCrypto.
	interface SubtleCrypto {
		timingSafeEqual?(a: ArrayBuffer | ArrayBufferView, b: ArrayBuffer | ArrayBufferView): boolean;
	}
}

export {};
