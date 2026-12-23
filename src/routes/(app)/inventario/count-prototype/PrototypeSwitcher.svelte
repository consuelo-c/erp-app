<script lang="ts">
	// PROTOTYPE for #1204, throwaway: the floating ‹ A › bar that cycles ?variant=, plus who's looking.
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { USERS, type Role } from './state.svelte';

	const VARIANTS = [
		{ key: 'A', name: 'Tabla + hoja inferior, vuelve al mismo sitio' },
		{ key: 'B', name: 'Renglones + pantalla completa, «Guardar y siguiente»' },
		{ key: 'C', name: 'Planilla de papel, cantidad grande, avanza sola' }
	];

	let { current, role = $bindable() }: { current: string; role: Role } = $props();

	const variant = $derived(VARIANTS.find((item) => item.key === current) ?? VARIANTS[0]);

	function go(step: number) {
		const index = VARIANTS.indexOf(variant);
		const next = VARIANTS[(index + step + VARIANTS.length) % VARIANTS.length];
		const url = new URL(page.url.href);
		url.searchParams.set('variant', next.key);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- PROTOTYPE
		goto(url, { replaceState: true });
	}

	function onkeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement;
		if (target.closest('input, textarea, select, [contenteditable]')) {
			return;
		}
		if ('ArrowLeft' === event.key) {
			go(-1);
		}
		if ('ArrowRight' === event.key) {
			go(1);
		}
	}
</script>

<svelte:window {onkeydown} />

{#if import.meta.env.DEV}
	<div class="switcher">
		<button type="button" onclick={() => go(-1)} aria-label="Anterior">‹</button>
		<span><b>{variant.key}</b> {variant.name}</span>
		<button type="button" onclick={() => go(1)} aria-label="Siguiente">›</button>
		<select bind:value={role} aria-label="Ver como">
			{#each Object.entries(USERS) as [key, user] (key)}
				<option value={key}>{user.name} ({user.reviewer ? 'gerente' : 'bodega'})</option>
			{/each}
		</select>
	</div>
{/if}

<style>
	.switcher {
		position: fixed;
		top: 8px;
		left: 50%;
		z-index: 1000;
		display: flex;
		gap: 6px;
		align-items: center;
		width: max-content;
		max-width: 96vw;
		padding: 4px 8px;
		font: 11px/1.2 system-ui;
		color: #fff;
		background: #c2185b;
		border-radius: 999px;
		box-shadow: 0 2px 8px rgb(0 0 0 / 40%);
		transform: translateX(-50%);
	}

	button {
		font-size: 18px;
		color: #fff;
		cursor: pointer;
		background: none;
		border: 0;
	}

	select {
		font: inherit;
		color: #fff;
		background: rgb(0 0 0 / 25%);
		border: 0;
		border-radius: 999px;
	}
</style>
