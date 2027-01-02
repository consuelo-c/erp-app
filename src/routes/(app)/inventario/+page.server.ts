import { fail } from '@sveltejs/kit';
import { DIRECTION_PARAM, SORT_PARAM } from '#lib/list-sort.ts';
import { POLICIES } from '#lib/roles.ts';
import { requireRole } from '#lib/server/actor.ts';
import { restoreFilters, saveFilters } from '#lib/server/list-filters.ts';
import { getDb } from '#lib/server/platform.ts';
import type { SaveResult } from '#lib/server/result.ts';
import {
	approveCount,
	editCount,
	findCountSheetProduct,
	listCountSheet,
	rejectCount,
	submitCount
} from '#lib/server/services/inventory.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies, locals, url }) => {
	requireRole(locals.user, POLICIES.inventoryCount);
	restoreFilters('inventario', url, cookies);
	const input = {
		search: url.searchParams.get('texto') ?? undefined,
		category: url.searchParams.get('categoria') ?? undefined,
		sort: url.searchParams.get(SORT_PARAM),
		direction: url.searchParams.get(DIRECTION_PARAM),
		page: url.searchParams.get('pagina') ?? undefined
	};
	const sheet = await listCountSheet(getDb(), input, locals.user);
	const openProduct = await findCountSheetProduct(
		getDb(),
		url.searchParams.get('producto'),
		locals.user
	);
	saveFilters('inventario', url, cookies);
	return {
		...sheet,
		openProduct
	};
};

function saved(result: SaveResult, productId: unknown) {
	if (!result.ok) {
		return fail(400, { message: result.message, errors: result.errors });
	}
	const saved = Number(productId);
	return { saved: Number.isFinite(saved) && 'string' === typeof productId ? saved : null };
}

export const actions: Actions = {
	send: async ({ locals, request }) => {
		requireRole(locals.user, POLICIES.inventoryCount);
		const form = await request.formData();
		const input = {
			productId: form.get('productId'),
			quantity: form.get('quantity'),
			note: form.get('note')
		};
		return saved(await submitCount(getDb(), input, locals.user), input.productId);
	},
	edit: async ({ locals, request }) => {
		requireRole(locals.user, POLICIES.inventoryCount);
		const form = await request.formData();
		const input = {
			id: form.get('id'),
			quantity: form.get('quantity'),
			note: form.get('note')
		};
		return saved(await editCount(getDb(), input, locals.user), form.get('productId'));
	},
	approve: async ({ locals, request }) => {
		requireRole(locals.user, POLICIES.inventoryReview);
		const form = await request.formData();
		const result = await approveCount(getDb(), { id: form.get('id') }, locals.user);
		return saved(result, form.get('productId'));
	},
	reject: async ({ locals, request }) => {
		requireRole(locals.user, POLICIES.inventoryReview);
		const form = await request.formData();
		const input = { id: form.get('id'), note: form.get('note') };
		return saved(await rejectCount(getDb(), input, locals.user), form.get('productId'));
	}
};
