<script lang="ts">
	// PROTOTYPE for #1204, throwaway: the count/review popup; `shape` frames it per variant.
	import Button from '#lib/components/Button.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import CountBody from './CountBody.svelte';
	import ReviewBody from './ReviewBody.svelte';
	import type { Sheet, SheetProduct } from './state.svelte';

	interface Props {
		sheet: Sheet;
		product: SheetProduct | null;
		shape: 'sheet' | 'full' | 'card';
		hasNextButton?: boolean;
		nextName?: string;
		onclose: () => void;
		ondone: (product: SheetProduct, goNext: boolean) => void;
	}

	let { sheet, product, shape, hasNextButton = false, nextName, onclose, ondone }: Props = $props();

	let mode = $state<'count' | 'review'>('count');
	let quantity = $state<number | null>(null);
	let note = $state('');
	let rejectNote = $state('');
	let isRejecting = $state(false);

	const pending = $derived(product ? sheet.pending(product.id) : undefined);
	const isOwn = $derived(pending?.by === sheet.user.name);

	$effect.pre(() => {
		if (!product) {
			return;
		}
		const opens = sheet.opens(product.id);
		mode = 'review' === opens ? 'review' : 'count';
		const own = 'edit' === opens ? sheet.pending(product.id) : undefined;
		quantity = own?.quantity ?? null;
		note = own?.note ?? '';
		rejectNote = '';
		isRejecting = false;
	});

	function syncOpen(dialog: HTMLDialogElement) {
		if (product && !dialog.open) {
			dialog.showModal();
		}
		if (!product && dialog.open) {
			dialog.close();
		}
	}

	function send(goNext: boolean) {
		if (!product || null === quantity || 0 > quantity) {
			return;
		}
		sheet.send(product, quantity, note);
		ondone(product, goNext);
	}

	function edit() {
		quantity = pending?.quantity ?? null;
		note = pending?.note ?? '';
		mode = 'count';
	}
</script>

<dialog
	class={['popup', `popup--${shape}`]}
	{@attach syncOpen}
	{onclose}
	onclick={(event) => event.target === event.currentTarget && onclose()}
>
	{#if product}
		<div class="popup__head">
			{#if 'full' === shape}
				<IconButton icon="back" label="Volver" onclick={onclose} />
			{/if}
			<h2 class="popup__title">
				<span class="popup__kind">{'review' === mode ? 'Revisar conteo' : 'Contar'}</span>
				{product.name}
			</h2>
			{#if 'full' !== shape}
				<IconButton icon="close" label="Cerrar" onclick={onclose} />
			{/if}
		</div>

		<div class="popup__body">
			{#if 'review' === mode && pending}
				<ReviewBody {sheet} {product} {pending} bind:rejectNote {isRejecting} />
			{:else}
				<CountBody {sheet} {product} bind:quantity bind:note isBig={'card' === shape} />
			{/if}
		</div>

		<div class="popup__actions">
			{#if 'review' === mode && pending}
				{#if isRejecting}
					<Button variant="secondary" onclick={() => (isRejecting = false)}>Cancelar</Button>
					<Button
						onclick={() => {
							sheet.reject(product, rejectNote);
							ondone(product, false);
						}}
					>
						Rechazar conteo
					</Button>
				{:else}
					{#if isOwn}<Button variant="secondary" onclick={edit}>Editar</Button>{/if}
					<Button variant="secondary" onclick={() => (isRejecting = true)}>Rechazar</Button>
					<Button
						onclick={() => {
							sheet.approve(product);
							ondone(product, false);
						}}
					>
						Aprobar
					</Button>
				{/if}
			{:else if hasNextButton}
				<Button variant="secondary" disabled={null === quantity} onclick={() => send(false)}>
					Enviar
				</Button>
				<Button disabled={null === quantity} onclick={() => send(true)}>Enviar y siguiente</Button>
			{:else}
				<Button disabled={null === quantity} onclick={() => send('card' === shape)}>
					{'card' === shape && nextName ? `Enviar · sigue ${nextName}` : 'Enviar conteo'}
				</Button>
			{/if}
		</div>
	{/if}
</dialog>

<style>
	.popup {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		padding: 0;
		color: var(--text-body);
		background: var(--surface-card);
		border: 0;
	}

	.popup:not([open]) {
		display: none;
	}

	.popup::backdrop {
		background: var(--scrim);
	}

	.popup--sheet {
		width: 100%;
		max-width: 640px;
		max-height: 92dvh;
		margin: auto auto 0;
		border-radius: var(--radius-dialog) var(--radius-dialog) 0 0;
	}

	.popup--full {
		width: 100%;
		max-width: 100%;
		height: 100dvh;
		max-height: 100dvh;
		margin: 0;
	}

	.popup--card {
		width: calc(100% - 24px);
		max-width: 480px;
		max-height: 90dvh;
		margin: auto;
		border-radius: var(--radius-dialog);
		box-shadow: var(--shadow-dialog);
	}

	.popup__head {
		display: flex;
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

	.popup__kind {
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
		gap: var(--control-gap);
		padding: var(--space-6) var(--space-8) var(--space-10);
		border-top: var(--border-w-hair) solid var(--border-default);
	}

	.popup__actions > :global(.btn) {
		flex: 1;
		min-height: var(--tap-min);
	}
</style>
