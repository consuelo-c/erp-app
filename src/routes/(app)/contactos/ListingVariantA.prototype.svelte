<!-- PROTOTYPE: variant A, throwaway -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Card from '#lib/components/Card.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import NotesMark from '#lib/components/NotesMark.svelte';
	import SortHeader from '#lib/components/SortHeader.svelte';
	import { contactBadges } from '#lib/contact-labels.ts';
	import type { ActiveSort } from '#lib/list-sort.ts';
	import { formatPhone, telHref } from '#lib/phone.ts';
	import { formatWhatsapp, whatsappUsernameHref } from '#lib/whatsapp.ts';

	let { contacts, labels, sort }: { contacts: any[]; labels: any[]; sort: ActiveSort } = $props();

	const openHref = (contact: { id: number }) =>
		resolve('/(app)/contactos/[id]', { id: String(contact.id) });
	const whatsappHref = (contact: { phone: string | null; whatsapp: string | null }) =>
		contact.whatsapp ? whatsappUsernameHref(contact.whatsapp) : `https://wa.me/${contact.phone}`;
</script>

{#snippet badgeList(contact: any)}
	{@const { badges, more } = contactBadges(contact, labels)}
	{#each badges as { text, tone }, i (i)}
		<Badge {tone}>{text}</Badge>
	{/each}
	{#if 0 < more}<span class="secondary">+{more}</span>{/if}
{/snippet}

<div class="phone-only">
	{#each contacts as contact (contact.id)}
		<div class="cardwrap">
			<Card>
				<a class="row-link name" href={openHref(contact)}>
					{contact.fullName}
					{#if contact.hasNotes}<NotesMark />{/if}
				</a>
				<div class="badges">{@render badgeList(contact)}</div>
				{#if contact.phone || contact.whatsapp}
					<div class="actions">
						{#if contact.phone}
							<Button variant="outlined" href={telHref(contact.phone)}>Llamar</Button>
						{/if}
						<Button
							variant="outlined"
							href={whatsappHref(contact)}
							target="_blank"
							rel="noopener">WhatsApp</Button
						>
					</div>
				{/if}
			</Card>
		</div>
	{/each}
</div>

<table class="table desktop-only">
	<colgroup>
		<col />
		<col style="width: 28%" />
		<col style="width: 11rem" />
		<col style="width: 12rem" />
		<col style="width: 7rem" />
	</colgroup>
	<thead>
		<tr>
			<SortHeader label="Nombre" column="name" active={sort} />
			<th>Etiquetas</th>
			<SortHeader label="Teléfono" column="phone" active={sort} />
			<th>WhatsApp</th>
			<th><span class="sr-only">Contactar</span></th>
		</tr>
	</thead>
	<tbody>
		{#each contacts as contact (contact.id)}
			<tr>
				<td class="name">
					<a class="row-link" href={openHref(contact)}>{contact.fullName}</a>
					{#if contact.hasNotes}<NotesMark />{/if}
				</td>
				<td><div class="badges">{@render badgeList(contact)}</div></td>
				<td class="nowrap">{contact.phone ? formatPhone(contact.phone) : ''}</td>
				<td class="nowrap">{contact.whatsapp ? formatWhatsapp(contact.whatsapp) : ''}</td>
				<td class="icons">
					{#if contact.phone}
						<IconButton icon="phone" label="Llamar" href={telHref(contact.phone)} />
					{/if}
					{#if contact.phone || contact.whatsapp}
						<IconButton
							icon="whatsapp"
							label="Escribir por WhatsApp"
							href={whatsappHref(contact)}
							target="_blank"
							rel="noopener"
						/>
					{/if}
				</td>
			</tr>
		{/each}
	</tbody>
</table>

<style>
	.phone-only {
		display: block;
	}

	.desktop-only {
		display: none;
	}

	.cardwrap {
		position: relative;
	}

	.name {
		font-size: var(--text-base);
		font-weight: var(--weight-semibold);
		overflow-wrap: anywhere;
	}

	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
		margin: var(--space-3) 0;
	}

	.secondary {
		font-size: var(--text-label);
		color: var(--text-secondary);
	}

	.actions {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-4);
		margin-top: var(--space-5);
	}

	.actions :global(.btn) {
		position: relative;
		z-index: 1;
		min-height: 48px;
	}

	.table {
		width: 100%;
		table-layout: fixed;
		border-collapse: collapse;
		font-size: var(--text-base);
	}

	.table :global(th) {
		padding: var(--space-4);
		font-size: var(--text-label);
		text-align: left;
		color: var(--text-secondary);
		border-bottom: var(--border-w-strong) solid var(--border-strong);
	}

	.table td {
		padding: var(--space-4);
		vertical-align: middle;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.table tbody tr {
		position: relative;
	}

	.table tbody tr:hover {
		background: var(--surface-subtle);
	}

	.table .badges {
		margin: 0;
	}

	.nowrap {
		white-space: nowrap;
	}

	.icons {
		white-space: nowrap;
	}

	.icons :global(.icon-btn) {
		position: relative;
		z-index: 1;
	}

	.row-link {
		color: inherit;
		text-decoration: none;
	}

	.row-link::after {
		position: absolute;
		inset: 0;
		content: '';
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}

	@container (width >= 1024px) {
		.phone-only {
			display: none;
		}

		.table.desktop-only {
			display: table;
		}
	}
</style>
