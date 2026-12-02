<script lang="ts">
	import Field from '$lib/components/Field.svelte';
	import Input from '$lib/components/Input.svelte';
	import { formatPesos } from '$lib/format';

	// «Totales»: the discount as a whole percentage of the items, with the pesos it works out to
	// beside it, the transport and the total, as typed. The order form and the quote form share it;
	// the server works the totals out again, through the same function.
	interface Props {
		discountPercent: string;
		/** The pesos the percentage works out to. */
		discount: number;
		/** A legacy discount's pesos, under its rounded percentage. */
		discountNote: string;
		transport: string;
		total: number;
		errorOf: (path: string) => string | undefined;
		/** A quote's empty transport is «por acordar»: «Total sin transporte». */
		totalLabel?: string;
		transportPlaceholder?: string;
		transportHint?: string;
	}

	let {
		discountPercent = $bindable(),
		discount,
		discountNote,
		transport = $bindable(),
		total,
		errorOf,
		totalLabel = 'Total',
		transportPlaceholder = '$0',
		transportHint
	}: Props = $props();
</script>

<h2 class="section-title">Totales</h2>
<div class="form-stack">
	<Field
		label="Descuento (%)"
		id="discount"
		error={errorOf('discount_percent')}
		hint={discountNote || undefined}
	>
		<div class="discount">
			<Input
				id="discount"
				inputmode="numeric"
				placeholder="0"
				aria-invalid={undefined !== errorOf('discount_percent')}
				bind:value={discountPercent}
			/>
			<span class="discount__pesos">{0 === discount ? '' : `−${formatPesos(discount)}`}</span>
		</div>
	</Field>
	<Field label="Transporte" id="transport" error={errorOf('transport_cost')} hint={transportHint}>
		<Input
			id="transport"
			inputmode="numeric"
			placeholder={transportPlaceholder}
			aria-invalid={undefined !== errorOf('transport_cost')}
			bind:value={transport}
		/>
	</Field>
</div>
<div class="summary-row summary-row--total">
	<span>{totalLabel}</span><span>{formatPesos(total)}</span>
</div>

<style>
	.section-title {
		margin: var(--space-4) 0 0;
	}

	/* The Design System's summary row: the total under its ink rule. */
	.summary-row {
		display: flex;
		gap: var(--space-5);
		align-items: center;
		justify-content: space-between;
		font-size: var(--text-base);
		line-height: var(--leading-loose);
		color: var(--text-secondary);
	}

	.summary-row > :last-child {
		font-weight: var(--weight-semibold);
		color: var(--text-body);
	}

	.summary-row--total {
		padding: var(--space-7) 0;
		font-size: var(--text-lg);
		font-weight: var(--weight-bold);
		line-height: 1.2;
		color: var(--text-body);
		border-top: var(--border-w) solid var(--border-strong);
	}

	.summary-row--total > :last-child {
		font: var(--type-total);
	}

	.discount {
		display: flex;
		gap: var(--space-6);
		align-items: center;
	}

	.discount__pesos {
		flex: none;
		min-width: 96px;
		font-size: var(--text-base);
		font-weight: var(--weight-semibold);
		color: var(--text-secondary);
	}
</style>
