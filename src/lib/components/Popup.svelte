<script lang="ts">
	import type { Snippet } from 'svelte';
	import IconButton from './IconButton.svelte';

	interface Props {
		open?: boolean;
		eyebrow: string;
		title: string;
		children: Snippet;
		actions: Snippet;
	}

	let { open = $bindable(false), eyebrow, title, children, actions }: Props = $props();

	const titleId = $props.id();

	function syncOpen(dialog: HTMLDialogElement) {
		if (open && !dialog.open) {
			dialog.showModal();
		}
		if (!open && dialog.open) {
			dialog.close();
		}
	}

	function closeOnScrim(event: MouseEvent) {
		if (event.target === event.currentTarget) {
			open = false;
		}
	}
</script>

<dialog
	class="popup"
	aria-labelledby={titleId}
	{@attach syncOpen}
	onclose={() => (open = false)}
	onclick={closeOnScrim}
>
	<div class="popup__head">
		<h2 class="popup__title" id={titleId}>
			<span class="popup__eyebrow">{eyebrow}</span>
			{title}
		</h2>
		<IconButton icon="close" label="Cerrar" size="lg" onclick={() => (open = false)} />
	</div>
	<div class="popup__body">{@render children()}</div>
	<div class="popup__actions">{@render actions()}</div>
</dialog>

<style>
	.popup {
		box-sizing: border-box;
		flex-direction: column;
		width: calc(100% - 2 * var(--screen-pad-x));
		max-width: var(--dialog-max-w);
		max-height: 90dvh;
		padding: 0;
		margin: auto;
		color: var(--text-body);
		background: var(--surface-card);
		border: 0;
		border-radius: var(--radius-dialog);
		box-shadow: var(--shadow-dialog);
	}

	.popup[open] {
		display: flex;
	}

	.popup::backdrop {
		background: var(--scrim);
	}

	.popup__head {
		display: flex;
		flex: none;
		gap: var(--space-4);
		align-items: center;
		padding: var(--space-8) var(--space-8) var(--space-4);
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.popup__title {
		flex: 1;
		margin: 0;
		font: var(--type-section-title);
	}

	.popup__eyebrow {
		display: block;
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
	}

	.popup__body {
		flex: 1;
		padding: var(--space-8);
		overflow-y: auto;
	}

	.popup__actions {
		display: flex;
		flex: none;
		gap: var(--control-gap);
		padding: var(--space-6) var(--space-8) var(--space-8);
		border-top: var(--border-w-hair) solid var(--border-default);
	}

	.popup__actions > :global(.btn),
	.popup__body :global(.btn),
	.popup__body :global(input),
	.popup__body :global(textarea) {
		min-height: var(--tap-min);
	}

	.popup__actions > :global(.btn) {
		flex: 1;
	}
</style>
