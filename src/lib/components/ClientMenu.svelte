<script lang="ts">
	import ActionMenu from '#lib/components/ActionMenu.svelte';
	import type { ClientMenuItem } from '#lib/client-menu.ts';

	let { items }: { items: ClientMenuItem[] } = $props();
</script>

<div class="client-menu">
	<ActionMenu
		actions={items.map(({ label, href, disabled }) => ({
			label,
			icon: 'external-link',
			group: 'view',
			disabled,
			...(null === href ? {} : { href })
		}))}
	/>
</div>

<style>
	.client-menu {
		display: flex;
		justify-content: flex-end;
		margin-top: var(--space-4);
	}
</style>
