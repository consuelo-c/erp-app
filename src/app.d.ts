declare global {
	namespace App {
		interface Locals {
			user: import('#lib/server/actor.ts').Actor | null;
		}
	}

	interface SubtleCrypto {
		timingSafeEqual?(a: ArrayBuffer | ArrayBufferView, b: ArrayBuffer | ArrayBufferView): boolean;
	}
}

export {};
