<!-- PROTOTYPE: variant C, throwaway -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge from '#lib/components/Badge.svelte';
	import Card from '#lib/components/Card.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import NotesMark from '#lib/components/NotesMark.svelte';
	import SortHeader from '#lib/components/SortHeader.svelte';
	import { contactBadges } from '#lib/contact-labels.ts';
	import type { ActiveSort } from '#lib/list-sort.ts';
	import { formatPhone, telHref } from '#lib/phone.ts';
	import { formatWhatsapp, whatsappUsernameHref } from '#lib/whatsapp.ts';

	let {
		contacts,
		labels,
		sort
	}: {
		contacts: {
			id: number;
			fullName: string;
			phone: string | null;
			whatsapp: string | null;
			labels: unknown;
			isEmployee: boolean;
			hasNotes: boolean;
		}[];
		labels: Parameters<typeof contactBadges>[1];
		sort: ActiveSort;
	} = $props();

	const openHref = (id: number) => resolve('/(app)/contactos/[id]', { id: String(id) });
	const whatsappHref = (contact: { phone: string | null; whatsapp: string | null }) =>
		contact.whatsapp ? whatsappUsernameHref(contact.whatsapp) : `https://wa.me/${contact.phone}`;
</script>

{#snippet badgeList(contact: (typeof contacts)[number])}
	{@const { badges, more } = contactBadges(contact as never, labels)}
	{#each badges as { text, tone }, i (i)}
		<Badge {tone}>{text}</Badge>
	{/each}
	{#if 0 < more}<span class="secondary">+{more}</span>{/if}
{/snippet}

<div class="phone-only">
	{#each contacts as contact (contact.id)}
		<div class="wrap">
			<Card>
				{#snippet head()}
					<span class="badges">{@render badgeList(contact)}</span>
				{/snippet}
				<div class="card-body">
					<div class="card-main">
						<a class="row-link name" href={openHref(contact.id)}>
							{contact.fullName}
							{#if contact.hasNotes}<NotesMark />{/if}
						</a>
						{#if contact.phone}
							<a class="call" href={telHref(contact.phone)}>
								<Icon name="phone" />{formatPhone(contact.phone)}
							</a>
						{/if}
						{#if contact.whatsapp}
							<span class="secondary">{formatWhatsapp(contact.whatsapp)}</span>
						{/if}
					</div>
					{#if contact.phone || contact.whatsapp}
						<a
							class="wa-btn"
							href={whatsappHref(contact)}
							target="_blank"
							rel="noopener"
							aria-label="Escribir por WhatsApp a {contact.fullName}"
						>
							<Icon name="whatsapp" />
						</a>
					{/if}
				</div>
			</Card>
		</div>
	{/each}
</div>

<table class="table desktop-only">
	<thead>
		<tr>
			<SortHeader label="Nombre" column="name" active={sort} />
			<th class="col-badges">Etiquetas</th>
			<SortHeader label="Teléfono" column="phone" active={sort} />
			<th class="end">Contactar</th>
		</tr>
	</thead>
	<tbody>
		{#each contacts as contact (contact.id)}
			<tr>
				<td>
					<a class="row-link" href={openHref(contact.id)}>{contact.fullName}</a>
					{#if contact.hasNotes}<NotesMark />{/if}
				</td>
				<td class="col-badges"><span class="badges">{@render badgeList(contact)}</span></td>
				<td class="nowrap">{contact.phone ? formatPhone(contact.phone) : ''}</td>
				<td class="end">
					<span class="actions">
						{#if contact.phone}
							<a class="pill" href={telHref(contact.phone)}><Icon name="phone" />Llamar</a>
						{/if}
						{#if contact.phone || contact.whatsapp}
							<a class="pill" href={whatsappHref(contact)} target="_blank" rel="noopener">
								<Icon name="whatsapp" />WhatsApp
							</a>
						{/if}
					</span>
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

	.wrap {
		position: relative;
	}

	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}

	.secondary {
		font-size: var(--text-md);
		color: var(--text-secondary);
	}

	.card-body {
		display: flex;
		gap: var(--space-6);
		align-items: center;
		justify-content: space-between;
	}

	.card-main {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.name {
		font-size: var(--text-base);
		font-weight: var(--weight-bold);
		overflow-wrap: anywhere;
	}

	.call {
		position: relative;
		z-index: 1;
		display: inline-flex;
		gap: var(--space-3);
		align-items: center;
		align-self: flex-start;
		min-height: 48px;
		font-size: var(--text-md);
		color: var(--text-secondary);
	}

	.wa-btn {
		position: relative;
		z-index: 1;
		display: flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 48px;
		height: 48px;
		color: var(--message-success-fg);
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-default);
		border-radius: var(--radius-round);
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

	.table {
		width: 100%;
		font-size: var(--text-base);
		table-layout: auto;
		border-collapse: collapse;
	}

	.table :global(th) {
		position: sticky;
		top: 0;
		z-index: 2;
		padding: var(--space-3) var(--space-4);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		text-align: left;
		background: var(--surface-subtle);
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

	.table tbody tr:nth-child(even) {
		background: color-mix(in srgb, var(--surface-subtle) 40%, transparent);
	}

	.table tbody tr:hover {
		background: var(--surface-highlight);
	}

	.col-badges {
		width: 1%;
		min-width: 140px;
	}

	.nowrap {
		white-space: nowrap;
	}

	.end {
		text-align: right;
	}

	.actions {
		display: inline-flex;
		gap: var(--space-3);
		justify-content: flex-end;
		white-space: nowrap;
	}

	.pill {
		position: relative;
		z-index: 1;
		display: inline-flex;
		gap: var(--space-2);
		align-items: center;
		padding: var(--space-2) var(--space-5);
		font-size: var(--text-md);
		color: var(--text-body);
		text-decoration: none;
		background: var(--surface-card);
		border: var(--border-w) solid var(--border-strong);
		border-radius: var(--radius-pill);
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
