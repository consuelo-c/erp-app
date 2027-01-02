<!-- PROTOTYPE: variant B, throwaway -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Badge from '#lib/components/Badge.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import NotesMark from '#lib/components/NotesMark.svelte';
	import SortHeader from '#lib/components/SortHeader.svelte';
	import { contactBadges } from '#lib/contact-labels.ts';
	import { formatPhone, telHref } from '#lib/phone.ts';
	import { formatWhatsapp, whatsappUsernameHref } from '#lib/whatsapp.ts';

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let { contacts, labels, sort }: { contacts: any[]; labels: any[]; sort: any } = $props();

	const href = (c: { id: number }) => resolve('/(app)/contactos/[id]', { id: String(c.id) });
	const reach = (c: { phone: string | null; whatsapp: string | null }) =>
		[c.phone && formatPhone(c.phone), c.whatsapp && formatWhatsapp(c.whatsapp)]
			.filter(Boolean)
			.join(' · ');
</script>

{#snippet actions(c: { phone: string | null; whatsapp: string | null })}
	{#if c.phone}
		<IconButton icon="phone" size="lg" label="Llamar al {formatPhone(c.phone)}" href={telHref(c.phone)} />
	{/if}
	{#if c.phone || c.whatsapp}
		<IconButton
			icon="whatsapp"
			size="lg"
			label="Escribir por WhatsApp"
			href={c.phone ? `https://wa.me/${c.phone}` : whatsappUsernameHref(c.whatsapp!)}
			target="_blank"
			rel="noopener"
		/>
	{/if}
{/snippet}

{#snippet badgeList(c: never)}
	{@const { badges, more } = contactBadges(c, labels)}
	{#each badges as { text, tone }, i (i)}
		<Badge {tone}>{text}</Badge>
	{/each}
	{#if 0 < more}<span class="secondary">+{more}</span>{/if}
{/snippet}

<ul class="listing-cards">
	{#each contacts as c (c.id)}
		<li class="listing-card">
			<div class="listing-card__main">
				<a class="row-link" href={href(c)}>
					<b>{c.fullName}</b>
					{#if c.hasNotes}<NotesMark />{/if}
				</a>
				<div class="listing-card__badges">{@render badgeList(c as never)}</div>
				{#if reach(c)}<div class="secondary">{reach(c)}</div>{/if}
			</div>
			<div class="listing-card__actions">{@render actions(c)}</div>
		</li>
	{/each}
</ul>

<table class="table">
	<thead>
		<tr>
			<SortHeader label="Contacto" column="name" active={sort} />
			<th>Etiquetas</th>
			<SortHeader label="Teléfono" column="phone" active={sort} />
		</tr>
	</thead>
	<tbody>
		{#each contacts as c (c.id)}
			<tr>
				<td class="main">
					<div class="main__row"><div class="main__text">
						<a class="row-link" href={href(c)}>
							<b>{c.fullName}</b>
							{#if c.hasNotes}<NotesMark />{/if}
						</a>
						{#if reach(c)}<div class="secondary">{reach(c)}</div>{/if}
					</div>
					<div class="hover-actions">{@render actions(c)}</div></div>
				</td>
				<td><div class="badges">{@render badgeList(c as never)}</div></td>
				<td class="nowrap">{c.phone ? formatPhone(c.phone) : ''}</td>
			</tr>
		{/each}
	</tbody>
</table>

<style>
	.secondary {
		font-size: var(--text-label);
		color: var(--text-secondary);
	}

	.row-link {
		color: inherit;
		text-decoration: none;
		overflow-wrap: anywhere;
	}

	.row-link::after {
		position: absolute;
		inset: 0;
		content: '';
	}

	.listing-cards {
		display: block;
		padding: 0;
		margin: 0;
		list-style: none;
		font-size: var(--text-base);
	}

	.listing-card {
		position: relative;
		display: flex;
		gap: var(--space-4);
		align-items: center;
		justify-content: space-between;
		padding: var(--space-4) 0;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.listing-card__main {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
	}

	.listing-card__badges,
	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}

	.listing-card__actions {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.table {
		display: none;
		width: 100%;
		font-size: var(--text-base);
		border-collapse: collapse;
		table-layout: auto;
	}

	.table th {
		padding: var(--space-4);
		font-size: var(--text-label);
		font-weight: var(--weight-bold);
		color: var(--text-secondary);
		text-align: left;
		border-bottom: calc(var(--border-w-strong) * 2) solid var(--border-strong);
	}

	.table td {
		padding: var(--space-5) var(--space-4);
		vertical-align: middle;
		border-bottom: var(--border-w-hair) solid var(--border-default);
	}

	.table tbody tr {
		position: relative;
	}

	.nowrap {
		white-space: nowrap;
	}

	.main {
		width: 50%;
	}

	.main__row {
		display: flex;
		gap: var(--space-4);
		align-items: center;
		justify-content: space-between;
	}

	.hover-actions {
		position: relative;
		z-index: 1;
		display: flex;
		gap: var(--space-2);
	}

	@media (hover: hover) {
		.hover-actions {
			visibility: hidden;
		}

		tr:hover .hover-actions,
		tr:focus-within .hover-actions {
			visibility: visible;
		}
	}

	@container (width >= 1024px) {
		.listing-cards {
			display: none;
		}

		.table {
			display: table;
		}
	}
</style>
