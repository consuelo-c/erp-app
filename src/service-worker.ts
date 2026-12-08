/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { build, files, version } from '$service-worker';

const sw = self as unknown as ServiceWorkerGlobalScope;

const CACHE_NAME = `shell-${version}`;
const SHELL_PAGE = '/';
const BROWSER_SHELLS = ['/despachos', '/reportes/alistar'];
const STATIC_ASSETS = new Set([...build, ...files]);

async function cacheShell() {
	const cache = await caches.open(CACHE_NAME);
	await cache.addAll([...STATIC_ASSETS, SHELL_PAGE, ...BROWSER_SHELLS]);
}

async function deleteOldCaches() {
	const cacheNames = await caches.keys();
	const oldCacheNames = cacheNames.filter((name) => CACHE_NAME !== name);
	await Promise.all(oldCacheNames.map((name) => caches.delete(name)));
}

async function fromCacheOrNetwork(request: Request) {
	const cached = await caches.match(request);
	return cached ?? fetch(request);
}

function findShellOf(pathname: string): string {
	const shell = BROWSER_SHELLS.find(
		(candidate) => candidate === pathname || pathname.startsWith(`${candidate}/`)
	);
	return shell ?? SHELL_PAGE;
}

async function fromNetworkOrShell(request: Request) {
	try {
		return await fetch(request);
	} catch (error) {
		const { pathname } = new URL(request.url);
		const shell = await caches.match(findShellOf(pathname));
		if (!shell) {
			throw error;
		}
		return shell;
	}
}

sw.addEventListener('install', (event) => {
	event.waitUntil(cacheShell());
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(deleteOldCaches());
});

sw.addEventListener('fetch', (event) => {
	if ('GET' !== event.request.method) {
		return;
	}
	const { pathname } = new URL(event.request.url);
	if (STATIC_ASSETS.has(pathname)) {
		event.respondWith(fromCacheOrNetwork(event.request));
		return;
	}
	if ('navigate' === event.request.mode) {
		event.respondWith(fromNetworkOrShell(event.request));
	}
});
