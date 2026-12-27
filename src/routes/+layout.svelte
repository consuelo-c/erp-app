<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import { moveOnEnter } from '#lib/form-enter.ts';

	let { children } = $props();
</script>

<svelte:head>
	<meta property="og:image" content="{page.url.origin}/icon-192.png" />
	<meta property="og:image:width" content="192" />
	<meta property="og:image:height" content="192" />
</svelte:head>

<svelte:window onkeydown={moveOnEnter} />

{@render children()}
