<script lang="ts">
	import Icon from './Icon.svelte';

	let { href }: { href: string } = $props();
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- an outside link -->
<a class="whatsapp" {href} target="_blank" rel="noopener" aria-label="Escríbenos por WhatsApp">
	<Icon name="whatsapp" />
</a>

<style>
	.whatsapp {
		position: fixed;
		right: var(--screen-pad-x);
		bottom: var(--space-12);
		z-index: var(--z-modal);
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
		width: var(--whatsapp-size);
		height: var(--whatsapp-size);
		color: var(--message-success-fg);
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-round);
	}

	.whatsapp:hover {
		color: var(--message-success-fg);
	}

	@media print {
		.whatsapp {
			display: none;
		}
	}

	@container (width >= 1024px) {
		.whatsapp {
			right: var(--space-14);
			bottom: var(--space-14);
		}
	}
</style>
