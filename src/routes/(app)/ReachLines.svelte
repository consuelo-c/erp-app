<script lang="ts">
	import IconButton from '#lib/components/IconButton.svelte';
	import { formatPhone } from '#lib/phone.ts';
	import { formatWhatsapp, whatsappUsernameHref } from '#lib/whatsapp.ts';

	interface Props {
		phone: string | null;
		whatsapp: string | null;
	}

	let { phone, whatsapp }: Props = $props();
</script>

{#if phone || whatsapp}
	<div class="reach-lines">
		{#if phone}
			{@const number = formatPhone(phone)}
			<div class="reach-lines__line">
				<span class="reach-lines__value">{number}</span>
				<IconButton icon="phone" size="lg" label="Llamar al {number}" href="tel:+{phone}" />
				<IconButton
					icon="whatsapp"
					size="lg"
					label="Escribir por WhatsApp al {number}"
					href="https://wa.me/{phone}"
					target="_blank"
					rel="noopener"
				/>
			</div>
		{/if}
		{#if whatsapp}
			{@const username = formatWhatsapp(whatsapp)}
			<div class="reach-lines__line">
				<span class="reach-lines__value">{username}</span>
				<IconButton
					icon="whatsapp"
					size="lg"
					label="Escribir por WhatsApp a {username}"
					href={whatsappUsernameHref(whatsapp)}
					target="_blank"
					rel="noopener"
				/>
			</div>
		{/if}
	</div>
{/if}

<style>
	.reach-lines {
		display: flex;
		flex-direction: column;
		gap: var(--space-11);
	}

	.reach-lines__line {
		display: flex;
		gap: var(--space-12);
		align-items: center;
		color: var(--link);
	}

	.reach-lines__value {
		color: var(--text-body);
	}
</style>
