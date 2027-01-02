import { z } from 'zod';
import { POLICIES } from '#lib/roles.ts';
import { requireRole, type Actor } from '../actor';
import { auditedInsert, auditedUpdate } from '../audit';
import { invalid, messageRefusal, refusal, type Refusal, type SaveResult } from '../result';
import { sortByCategoryThenName, sortByName, sortByNumberThenName } from '#lib/catalog.ts';
import { matchesStatus } from '#lib/status-filter.ts';
import { fold } from '#lib/format.ts';
import { pageOfList, sortFields } from '../query';
import { firstNoteStatements, hasNotesSql, readNotes, type Note } from './notes';
import { openingStock } from './stock';

export const CATEGORIES = [
	'CHAIRS_TABLES',
	'LINENS',
	'GLASSWARE',
	'CUTLERY',
	'TABLEWARE',
	'CHAFERS_TRAYS',
	'DECOR'
] as const;

export type Category = (typeof CATEGORIES)[number];

export type Product = {
	id: number;
	name: string;
	category: Category;
	variantGroup: string | null;
	variantName: string | null;
	description: string | null;
	websiteUrl: string | null;
	replacementCost: number | null;
	rentalPrice: number;
	totalQuantity: number;
	isActive: boolean;
};

export type VariantGroup = { name: string; category: Category };

export type ListedProduct = Product & { hasNotes: boolean };

type ProductRow = {
	id: number;
	name: string;
	category: Category;
	variant_group: string | null;
	variant_name: string | null;
	rental_price: number;
	total_quantity: number;
	active: number;
	attributes: string;
};

const blankableTextSchema = z
	.string()
	.trim()
	.optional()
	.transform((value) => value || undefined);

const productAttributesSchema = z.strictObject({
	description: blankableTextSchema,
	website_url: blankableTextSchema,
	replacement_cost: z.number().int().positive().optional()
});

type ProductAttributes = z.input<typeof productAttributesSchema>;

function attributesJson(attributes: ProductAttributes): string {
	const { description, website_url, replacement_cost } = productAttributesSchema.parse(attributes);
	return JSON.stringify({ description, website_url, replacement_cost });
}

const WEBSITE_URL_MESSAGE = 'Escribe una dirección web válida, que empiece con https://';

function withHttps(address: string): string {
	return /^[a-z][a-z\d+.-]*:/i.test(address) ? address : `https://${address}`;
}

function isWebsiteUrl(address: string): boolean {
	if (!URL.canParse(address)) {
		return false;
	}
	const { protocol, hostname } = new URL(address);
	return 'https:' === protocol && /\.[a-z]{2,}$/i.test(hostname);
}

const websiteUrlSchema = z
	.string()
	.trim()
	.optional()
	.transform((value) => (value ? withHttps(value) : undefined))
	.refine((value) => undefined === value || isWebsiteUrl(value), WEBSITE_URL_MESSAGE);

const optionalTextSchema = z
	.string()
	.trim()
	.optional()
	.transform((value) => value || null);

const wholeNumberSchema = (message: string) =>
	z
		.string()
		.transform((value) => value.replace(/\D/g, ''))
		.pipe(z.string().min(1, message))
		.transform(Number);

const REPLACEMENT_COST_MESSAGE = 'Escribe el costo en pesos enteros, mayor que cero';

const replacementCostSchema = z
	.string()
	.optional()
	.transform((value) => value?.replace(/[\s$]/g, '') || undefined)
	.refine((value) => undefined === value || /^\d+(\.\d{3})*$/.test(value), REPLACEMENT_COST_MESSAGE)
	.transform((value) => (undefined === value ? undefined : Number(value.replace(/\./g, ''))))
	.refine((value) => undefined === value || 0 < value, REPLACEMENT_COST_MESSAGE);

const productSchema = z
	.object({
		name: z.string().trim().min(1, 'Escribe el nombre'),
		category: z.enum(CATEGORIES, 'Escoge la categoría'),
		variant_group: optionalTextSchema,
		new_variant_group: optionalTextSchema,
		variant_name: optionalTextSchema,
		description: z.string().optional(),
		website_url: websiteUrlSchema,
		replacement_cost: replacementCostSchema,
		rental_price: wholeNumberSchema('Escribe el precio por día').pipe(
			z.number().positive('El precio por día debe ser mayor que cero')
		),
		active: z
			.enum(['on', 'off'])
			.optional()
			.transform((value) => ('on' === value ? 1 : 0))
	})
	.transform((typed) => {
		const { new_variant_group, description, website_url, replacement_cost, ...columns } = typed;
		return {
			columns: {
				...columns,
				variant_group: new_variant_group ?? columns.variant_group,
				attributes: attributesJson({ description, website_url, replacement_cost })
			},
			isNewGroup: null !== new_variant_group
		};
	})
	.refine(({ columns }) => null === columns.variant_group || null !== columns.variant_name, {
		message: 'Escribe la variante',
		path: ['variant_name']
	})
	.refine(({ columns }) => null !== columns.variant_group || null === columns.variant_name, {
		message: 'Escoge el grupo de la variante',
		path: ['variant_group']
	});

type ParsedProduct = z.output<typeof productSchema>;

const newProductSchema = productSchema.and(
	z.object({
		total_quantity: wholeNumberSchema('Escribe la cantidad total'),
		note: z.string().optional()
	})
);

const idSchema = z.object({ id: z.coerce.number().int().positive() });

const PRODUCT_COLUMNS =
	'id, name, category, variant_group, variant_name, rental_price, total_quantity, active, attributes';

const SELECT_PRODUCT = `select ${PRODUCT_COLUMNS} from products`;

const SELECT_LISTED_PRODUCT = `select ${PRODUCT_COLUMNS}, ${hasNotesSql('PRODUCT')} as has_notes from products`;

function toProduct(row: ProductRow): Product {
	const attributes = productAttributesSchema.parse(JSON.parse(row.attributes));
	return {
		id: row.id,
		name: row.name,
		category: row.category,
		variantGroup: row.variant_group,
		variantName: row.variant_name,
		description: attributes.description ?? null,
		websiteUrl: attributes.website_url ?? null,
		replacementCost: attributes.replacement_cost ?? null,
		rentalPrice: row.rental_price,
		totalQuantity: row.total_quantity,
		isActive: 1 === row.active
	};
}

async function findRow(db: D1Database, id: number): Promise<ProductRow | null> {
	return db.prepare(`${SELECT_PRODUCT} where id = ?`).bind(id).first<ProductRow>();
}

async function groupExists(db: D1Database, group: string): Promise<boolean> {
	const row = await db
		.prepare('select 1 from products where variant_group = ? collate nocase')
		.bind(group)
		.first();
	return null !== row;
}

async function findGroupProblem(
	db: D1Database,
	{ columns, isNewGroup }: ParsedProduct
): Promise<Refusal | null> {
	if (null === columns.variant_group) {
		return null;
	}
	const exists = await groupExists(db, columns.variant_group);
	if (isNewGroup && exists) {
		return refusal('new_variant_group', 'Ese grupo ya existe: escógelo de la lista');
	}
	if (!isNewGroup && !exists) {
		return refusal('variant_group', 'Escoge un grupo de la lista');
	}
	return null;
}

const DUPLICATE_VARIANT = refusal('variant_name', 'Esa variante ya existe en el grupo');

async function batchUnlessDuplicateVariant(
	db: D1Database,
	statements: D1PreparedStatement[]
): Promise<D1Result[] | null> {
	try {
		return await db.batch(statements);
	} catch (error) {
		if (String(error).includes('UNIQUE constraint failed: products.variant_group')) {
			return null;
		}
		throw error;
	}
}

export const PRODUCT_STATUSES = ['activos', 'inactivos', 'todos'] as const;

const listSchema = z.object({
	search: z.string().trim().catch(''),
	category: z.enum(CATEGORIES).optional().catch(undefined),
	status: z.enum(PRODUCT_STATUSES).catch('activos'),
	...sortFields(['name', 'category', 'price', 'stock']),
	page: z.coerce.number().int().min(1).catch(1)
});

export type ProductFilters = z.output<typeof listSchema>;

export type ProductList = {
	products: ListedProduct[];
	hasRecords: boolean;
	total: number;
	pageCount: number;
	filters: ProductFilters;
};

export function matchesSearch(
	product: Pick<Product, 'name' | 'variantGroup' | 'variantName'>,
	search: string
): boolean {
	const { name, variantGroup, variantName } = product;
	const folded = fold(search);
	return [name, variantGroup, variantName].some(
		(text) => null !== text && fold(text).includes(folded)
	);
}

async function readProducts(db: D1Database): Promise<ListedProduct[]> {
	const { results } = await db
		.prepare(SELECT_LISTED_PRODUCT)
		.all<ProductRow & { has_notes: number }>();
	return results.map((row) => ({
		...toProduct(row),
		hasNotes: 1 === row.has_notes
	}));
}

function filterProducts(
	products: ListedProduct[],
	filters: Pick<ProductFilters, 'search' | 'category' | 'status'>
): ListedProduct[] {
	return products
		.filter(({ category }) => undefined === filters.category || category === filters.category)
		.filter((product) => matchesStatus(product.isActive, filters.status))
		.filter((product) => matchesSearch(product, filters.search));
}

function sortProducts(products: ListedProduct[], filters: ProductFilters): ListedProduct[] {
	const direction = filters.direction ?? 'asc';
	if ('category' === filters.sort) {
		return sortByCategoryThenName(products, direction);
	}
	if ('price' === filters.sort) {
		return sortByNumberThenName(products, direction, (product) => product.rentalPrice);
	}
	if ('stock' === filters.sort) {
		return sortByNumberThenName(products, direction, (product) => product.totalQuantity);
	}
	return sortByName(products, direction);
}

export async function listProducts(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<ProductList> {
	requireRole(actor, POLICIES.products);
	const parsed = listSchema.parse(input ?? {});
	const everyone = await readProducts(db);
	const matching = sortProducts(filterProducts(everyone, parsed), parsed);
	const { items, total, page, pageCount } = pageOfList(matching, parsed.page);
	return {
		products: items,
		hasRecords: 0 < everyone.length,
		total,
		pageCount,
		filters: { ...parsed, page }
	};
}

export async function listVariantGroups(
	db: D1Database,
	actor: Actor | null
): Promise<VariantGroup[]> {
	requireRole(actor, POLICIES.manageProducts);
	const { results } = await db
		.prepare(
			'select variant_group as name, min(category) as category from products where variant_group is not null group by variant_group order by variant_group collate nocase'
		)
		.all<VariantGroup>();
	return results;
}

export type ProductDetail = Product & { notes: Note[] };

export async function getProduct(
	db: D1Database,
	id: number,
	actor: Actor | null
): Promise<ProductDetail | null> {
	requireRole(actor, POLICIES.products);
	const [row, notes] = await Promise.all([
		findRow(db, id),
		readNotes(db, { subject: 'PRODUCT', id }, actor)
	]);
	return null === row ? null : { ...toProduct(row), notes };
}

export async function createProduct(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.manageProducts);
	const parsed = newProductSchema.safeParse(input);
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const groupProblem = await findGroupProblem(db, parsed.data);
	if (null !== groupProblem) {
		return groupProblem;
	}
	const statements = auditedInsert(db, {
		table: 'products',
		entityType: 'PRODUCT',
		actor,
		values: parsed.data.columns,
		...openingStock(parsed.data.total_quantity)
	});
	const firstNote = firstNoteStatements(db, { subject: 'PRODUCT', text: parsed.data.note }, actor);
	const results = await batchUnlessDuplicateVariant(db, [...statements, ...firstNote]);
	if (null === results) {
		return DUPLICATE_VARIANT;
	}
	return { ok: true, id: results[0].meta.last_row_id };
}

async function applyEdit(
	db: D1Database,
	actor: Actor,
	{ row, product }: { row: ProductRow; product: ParsedProduct }
): Promise<SaveResult<{ id: number }>> {
	const { id, ...current } = row;
	const saved = { ok: true as const, id };
	const statements = auditedUpdate(db, {
		table: 'products',
		entityType: 'PRODUCT',
		actor,
		id,
		current,
		changes: product.columns,
		jsonColumns: ['attributes']
	});
	if (0 === statements.length) {
		return saved;
	}
	const results = await batchUnlessDuplicateVariant(db, statements);
	return null === results ? DUPLICATE_VARIANT : saved;
}

export async function updateProduct(
	db: D1Database,
	input: unknown,
	actor: Actor | null
): Promise<SaveResult<{ id: number }>> {
	requireRole(actor, POLICIES.manageProducts);
	const parsedId = idSchema.safeParse(input);
	const parsed = productSchema.safeParse(input);
	if (!parsedId.success) {
		return invalid(parsedId.error);
	}
	if (!parsed.success) {
		return invalid(parsed.error);
	}
	const row = await findRow(db, parsedId.data.id);
	if (null === row) {
		return messageRefusal('Ese producto no existe');
	}
	const groupProblem = await findGroupProblem(db, parsed.data);
	if (null !== groupProblem) {
		return groupProblem;
	}
	return applyEdit(db, actor, { row, product: parsed.data });
}

export type CatalogProduct = Pick<
	Product,
	'id' | 'name' | 'category' | 'variantGroup' | 'variantName' | 'rentalPrice' | 'totalQuantity'
>;

export async function listCatalogProducts(
	db: D1Database,
	actor: Actor | null
): Promise<CatalogProduct[]> {
	requireRole(actor, POLICIES.products);
	const products = await readProducts(db);
	return products
		.sort((first, second) => first.name.localeCompare(second.name, 'es'))
		.filter((product) => product.isActive)
		.map(({ id, name, category, variantGroup, variantName, rentalPrice, totalQuantity }) => ({
			id,
			name,
			category,
			variantGroup,
			variantName,
			rentalPrice,
			totalQuantity
		}));
}
