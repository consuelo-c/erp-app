<!-- PROTOTYPE, throwaway (#1230). Never merge to main. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { PROTO_ROLE_SETS, PROTO_VARIANTS } from '#lib/prototype-nav.ts';
	import { proto, setProto } from '#lib/prototype-state.svelte.ts';

	const index = $derived(
		Math.max(
			0,
			PROTO_VARIANTS.findIndex((option) => option.key === proto.variant)
		)
	);

	$effect(() => {
		const fromUrl = page.url.searchParams.get('variant');
		if (fromUrl && fromUrl !== proto.variant) {
			setProto(fromUrl, proto.roles);
		}
	});

	function go(step: number) {
		const next = PROTO_VARIANTS[(index + step + PROTO_VARIANTS.length) % PROTO_VARIANTS.length];
		setProto(next.key, proto.roles);
		const url = new URL(page.url.href);
		url.searchParams.set('variant', next.key);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- throwaway prototype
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
		<button type="button" onclick={() => go(-1)} aria-label="Previous variant">←</button>
		<span>{PROTO_VARIANTS[index].key} ({PROTO_VARIANTS[index].name})</span>
		<button type="button" onclick={() => go(1)} aria-label="Next variant">→</button>
		<select
			aria-label="Simulated roles"
			value={proto.roles}
			onchange={(event) => setProto(proto.variant, event.currentTarget.value)}
		>
			{#each PROTO_ROLE_SETS as set (set.key)}
				<option value={set.key}>{set.name}</option>
			{/each}
		</select>
	</div>
{/if}

<style>
	/* stylelint-disable */
	.switcher {
		position: fixed;
		top: 8px;
		left: 50%;
		z-index: 100;
		display: flex;
		gap: 8px;
		align-items: center;
		padding: 6px 10px;
		font:
			600 12px/1 ui-monospace,
			monospace;
		color: #fff;
		white-space: nowrap;
		background: #7c3aed;
		border-radius: 999px;
		box-shadow: 0 6px 20px rgb(0 0 0 / 30%);
		transform: translateX(-50%);
	}

	.switcher button {
		width: 28px;
		height: 28px;
		font: inherit;
		color: #fff;
		cursor: pointer;
		background: rgb(255 255 255 / 15%);
		border: 0;
		border-radius: 999px;
	}

	.switcher select {
		font: inherit;
		color: #fff;
		background: rgb(255 255 255 / 15%);
		border: 0;
		border-radius: 999px;
		padding: 4px 6px;
	}
</style>
