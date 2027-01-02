<script lang="ts">
	import { formatInstant } from '#lib/datetime.ts';
	import { PAYMENT_METHOD_LABELS } from '#lib/labels.ts';
	import type { CashBookRow } from '#lib/server/services/cash.ts';

	interface Props {
		entry: Pick<CashBookRow, 'recordedAt' | 'recordedBy' | 'method'>;
		description: string;
	}

	let { entry, description }: Props = $props();
</script>

<dl class="details">
	<dt>Registrado</dt>
	<dd>{formatInstant(entry.recordedAt)}</dd>
	<dt>Registró</dt>
	<dd>{entry.recordedBy}</dd>
	<dt>Método</dt>
	<dd>{PAYMENT_METHOD_LABELS[entry.method]}</dd>
	{#if description}
		<dt>Descripción</dt>
		<dd>{description}</dd>
	{/if}
</dl>
