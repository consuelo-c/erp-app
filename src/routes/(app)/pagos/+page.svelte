<script lang="ts">
	import MovementEditForm from './MovementEditForm.svelte';
	import MovementForm from './MovementForm.svelte';
	import PaymentForm from './PaymentForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

{#if null !== data.movementMode}
	{#if 'editar' === data.movementMode}
		<MovementEditForm {data} {form} />
	{:else}
		<MovementForm {data} {form} />
	{/if}
{:else}
	<PaymentForm {data} {form} />
{/if}
