import { sql } from 'drizzle-orm';
import {
	check,
	index,
	integer,
	sqliteTable,
	text,
	unique,
	uniqueIndex,
	type AnySQLiteColumn
} from 'drizzle-orm/sqlite-core';

const auditColumns = {
	createdAt: integer('created_at').notNull(),
	createdBy: text('created_by').notNull(),
	updatedAt: integer('updated_at').notNull(),
	updatedBy: text('updated_by').notNull()
};

export const settings = sqliteTable('settings', {
	key: text('key').primaryKey(),
	value: text('value').notNull(),
	...auditColumns
});

// Append-only. Drizzle can't express triggers, so the initial migration appends two by hand that
// abort any UPDATE or DELETE: re-add them whenever a migration recreates the table (drizzle does, to
// add a CHECK).
export const events = sqliteTable(
	'events',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		entityType: text('entity_type').notNull(),
		entityId: integer('entity_id'),
		entityKey: text('entity_key'),
		action: text('action').notNull(),
		actorUsername: text('actor_username').notNull(),
		actorKind: text('actor_kind').notNull(),
		before: text('before'),
		after: text('after'),
		reason: text('reason'),
		ip: text('ip'),
		userAgent: text('user_agent'),
		createdAt: integer('created_at').notNull()
	},
	(table) => [
		check(
			'events_actor_kind',
			sql`${table.actorKind} IN ('user', 'system', 'agent', 'integration')`
		),
		check('events_entity_id_or_key', sql`${table.entityId} IS NULL OR ${table.entityKey} IS NULL`),
		index('events_created_at').on(table.createdAt),
		index('events_actor_username').on(table.actorUsername),
		index('events_entity_type_action').on(table.entityType, table.action),
		index('events_entity').on(table.entityType, table.entityId)
	]
);

export const contacts = sqliteTable('contacts', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	phone: text('phone'),
	whatsapp: text('whatsapp'),
	fullName: text('full_name').notNull(),
	documentId: text('document_id').notNull().unique(),
	labels: text('labels').notNull().default('[]'),
	attributes: text('attributes').notNull().default('{}'),
	...auditColumns
});

export const employees = sqliteTable('employees', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	contactId: integer('contact_id')
		.notNull()
		.unique()
		.references(() => contacts.id),
	attributes: text('attributes').notNull().default('{}'),
	...auditColumns
});

export const users = sqliteTable('users', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	username: text('username').notNull().unique(),
	roles: text('roles').notNull(),
	employeeId: integer('employee_id')
		.unique()
		.references(() => employees.id),
	passwordHash: text('password_hash').notNull(),
	passwordSalt: text('password_salt').notNull(),
	passwordIterations: integer('password_iterations').notNull(),
	active: integer('active').notNull().default(1),
	...auditColumns
});

export const sessions = sqliteTable(
	'sessions',
	{
		id: text('id').primaryKey(),
		userId: integer('user_id')
			.notNull()
			.references(() => users.id),
		expiresAt: integer('expires_at').notNull(),
		...auditColumns
	},
	(table) => [index('sessions_user_id').on(table.userId)]
);

export const timesheets = sqliteTable(
	'timesheets',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		employeeId: integer('employee_id')
			.notNull()
			.references(() => employees.id),
		workDate: text('work_date').notNull(),
		morningIn: text('morning_in'),
		morningOut: text('morning_out'),
		afternoonIn: text('afternoon_in'),
		afternoonOut: text('afternoon_out'),
		...auditColumns
	},
	(table) => [unique('timesheets_employee_id_work_date').on(table.employeeId, table.workDate)]
);

export const payrollRuns = sqliteTable(
	'payroll_runs',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		employeeId: integer('employee_id')
			.notNull()
			.references(() => employees.id),
		status: text('status').notNull().default('DRAFT'),
		weekNumber: integer('week_number').notNull(),
		periodStart: text('period_start').notNull(),
		periodEnd: text('period_end').notNull(),
		paymentDate: text('payment_date').notNull(),
		employeeSnapshot: text('employee_snapshot').notNull(),
		preparedBy: text('prepared_by').notNull(),
		earnings: text('earnings').notNull(),
		deductions: text('deductions').notNull(),
		settingsSnapshot: text('settings_snapshot').notNull(),
		totalEarnings: integer('total_earnings').notNull(),
		totalDeductions: integer('total_deductions').notNull(),
		netPay: integer('net_pay').notNull(),
		...auditColumns
	},
	(table) => [
		unique('payroll_runs_employee_id_period_start').on(table.employeeId, table.periodStart),
		check('payroll_runs_status', sql`${table.status} IN ('DRAFT', 'PAID')`)
	]
);

export const products = sqliteTable(
	'products',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		name: text('name').notNull(),
		category: text('category').notNull(),
		variantGroup: text('variant_group'),
		variantName: text('variant_name'),
		rentalPrice: integer('rental_price').notNull(),
		totalQuantity: integer('total_quantity').notNull(),
		active: integer('active').notNull().default(1),
		attributes: text('attributes').notNull().default('{}'),
		...auditColumns
	},
	(table) => [
		uniqueIndex('products_variant_unique').on(
			sql`${table.variantGroup} COLLATE NOCASE`,
			sql`${table.variantName} COLLATE NOCASE`
		),
		check(
			'products_category',
			sql`${table.category} IN ('CHAIRS_TABLES', 'LINENS', 'GLASSWARE', 'CUTLERY', 'TABLEWARE', 'CHAFERS_TRAYS', 'DECOR')`
		)
	]
);

export const orders = sqliteTable(
	'orders',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		publicToken: text('public_token').notNull().unique(),
		clientId: integer('client_id')
			.notNull()
			.references(() => contacts.id),
		status: text('status').notNull(),
		hasIncident: integer('has_incident').notNull().default(0),
		eventDate: text('event_date').notNull(),
		deliveryDate: text('delivery_date').notNull(),
		pickupDate: text('pickup_date').notNull(),
		rentalDays: integer('rental_days').notNull(),
		clientAttributes: text('client_attributes').notNull(),
		deliveryAttributes: text('delivery_attributes').notNull(),
		pickupAttributes: text('pickup_attributes').notNull(),
		orderItems: text('order_items').notNull(),
		itemsTotal: integer('items_total').notNull(),
		transportCost: integer('transport_cost').notNull().default(0),
		orderTotal: integer('order_total').notNull(),
		depositAmount: integer('deposit_amount').notNull().default(0),
		attributes: text('attributes').notNull().default('{}'),
		receivableId: integer('receivable_id').references((): AnySQLiteColumn => receivables.id),
		...auditColumns
	},
	(table) => [
		index('orders_delivery_date').on(table.deliveryDate),
		index('orders_pickup_date').on(table.pickupDate),
		index('orders_event_date').on(table.eventDate),
		index('orders_status').on(table.status),
		index('orders_client_id').on(table.clientId),
		index('orders_receivable_id').on(table.receivableId),
		check(
			'orders_status',
			sql`${table.status} IN ('CONFIRMED', 'PICKED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'OUT_FOR_PICKUP', 'COMPLETED', 'CANCELLED')`
		),
		// coalesce: a missing method makes json_extract NULL, and a CHECK that evaluates to NULL passes.
		check(
			'orders_delivery_method',
			sql`coalesce(json_extract(${table.deliveryAttributes}, '$.method'), '') IN ('COMPANY_DELIVERY', 'CLIENT_PICKUP', 'EXTERNAL_CARRIER')`
		),
		check(
			'orders_pickup_method',
			sql`coalesce(json_extract(${table.pickupAttributes}, '$.method'), '') IN ('COMPANY_PICKUP', 'CLIENT_RETURN', 'EXTERNAL_CARRIER')`
		)
	]
);

export const receivables = sqliteTable(
	'receivables',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		clientId: integer('client_id')
			.notNull()
			.references(() => contacts.id),
		issueDate: text('issue_date').notNull(),
		attributes: text('attributes').notNull().default('{}'),
		...auditColumns
	},
	(table) => [index('receivables_client_id').on(table.clientId)]
);

export const quotes = sqliteTable(
	'quotes',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		publicToken: text('public_token').notNull().unique(),
		clientId: integer('client_id')
			.notNull()
			.references(() => contacts.id),
		orderId: integer('order_id')
			.unique()
			.references(() => orders.id),
		eventDate: text('event_date'),
		validUntil: text('valid_until').notNull(),
		rentalDays: integer('rental_days').notNull(),
		clientAttributes: text('client_attributes').notNull(),
		quoteItems: text('quote_items').notNull(),
		itemsTotal: integer('items_total').notNull(),
		transportCost: integer('transport_cost'),
		transportedBy: text('transported_by').notNull().default('COMPANY'),
		quoteTotal: integer('quote_total').notNull(),
		attributes: text('attributes').notNull().default('{}'),
		...auditColumns
	},
	(table) => [
		index('quotes_client_id').on(table.clientId),
		index('quotes_valid_until').on(table.validUntil),
		check('quotes_transported_by', sql`${table.transportedBy} IN ('COMPANY', 'CLIENT')`)
	]
);

export const incidents = sqliteTable(
	'incidents',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		orderId: integer('order_id')
			.notNull()
			.references(() => orders.id),
		incidentItems: text('incident_items').notNull(),
		incidentDescription: text('incident_description').notNull(),
		responsibleParty: text('responsible_party').notNull().default('UNDETERMINED'),
		status: text('status').notNull().default('ACTIVE'),
		reversalReason: text('reversal_reason'),
		reversedBy: text('reversed_by'),
		reversedAt: integer('reversed_at'),
		...auditColumns
	},
	(table) => [
		index('incidents_order_id').on(table.orderId),
		check(
			'incidents_responsible_party',
			sql`${table.responsibleParty} IN ('UNDETERMINED', 'CLIENT', 'CARRIER', 'COMPANY')`
		),
		check('incidents_status', sql`${table.status} IN ('ACTIVE', 'REVERSED')`)
	]
);

export const inventoryCounts = sqliteTable(
	'inventory_counts',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		status: text('status').notNull(),
		inventoryItems: text('inventory_items').notNull(),
		reviewNote: text('review_note'),
		reviewedBy: text('reviewed_by'),
		reviewedAt: integer('reviewed_at'),
		reversalReason: text('reversal_reason'),
		reversedBy: text('reversed_by'),
		reversedAt: integer('reversed_at'),
		...auditColumns
	},
	(table) => [
		check(
			'inventory_counts_status',
			sql`${table.status} IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'REVERSED')`
		)
	]
);

export const cashMovements = sqliteTable(
	'cash_movements',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		concept: text('concept').notNull(),
		paymentMethod: text('payment_method').notNull(),
		amount: integer('amount').notNull(),
		movementDate: text('movement_date').notNull(),
		entityType: text('entity_type'),
		entityId: integer('entity_id'),
		payee: text('payee'),
		attributes: text('attributes').notNull().default('{}'),
		receiptNumber: integer('receipt_number').notNull(),
		reversesId: integer('reverses_id')
			.unique()
			.references((): AnySQLiteColumn => cashMovements.id),
		...auditColumns
	},
	(table) => [
		index('cash_movements_entity').on(table.entityType, table.entityId),
		uniqueIndex('cash_movements_receipt_number').on(
			sql`(${table.amount} > 0)`,
			table.receiptNumber
		),
		check('cash_movements_amount', sql`${table.amount} <> 0`),
		check(
			'cash_movements_entity_pair',
			sql`(${table.entityType} IS NULL) = (${table.entityId} IS NULL)`
		),
		check(
			'cash_movements_concept_link',
			sql`CASE
				WHEN ${table.concept} = 'INSTALLMENT' THEN ${table.entityType} IS 'ORDER' AND (${table.amount} > 0) = (${table.reversesId} IS NULL)
				WHEN ${table.concept} IN ('SECURITY_DEPOSIT', 'CANCELLATION_FEE', 'DAMAGE_CHARGE') THEN ${table.entityType} IS 'ORDER' AND (${table.amount} > 0) = (${table.reversesId} IS NULL)
				WHEN ${table.concept} IN ('INSTALLMENT_REFUND', 'DEPOSIT_REFUND', 'CARRIER_PAYMENT') THEN ${table.entityType} IS 'ORDER' AND (${table.amount} < 0) = (${table.reversesId} IS NULL)
				WHEN ${table.concept} = 'PAYROLL' THEN ${table.entityType} IS 'PAYROLL_RUN' AND (${table.amount} < 0) = (${table.reversesId} IS NULL)
				WHEN ${table.concept} = 'OTHER_INCOME' THEN ${table.entityType} IS NULL AND (${table.amount} > 0) = (${table.reversesId} IS NULL)
				WHEN ${table.concept} IN ('TRANSPORT_EXPENSE', 'SUPPLIES_EXPENSE', 'RENT', 'OTHER_EXPENSE') THEN ${table.entityType} IS NULL AND (${table.amount} < 0) = (${table.reversesId} IS NULL)
				ELSE 0
			END`
		),
		check(
			'cash_movements_payment_method',
			sql`${table.paymentMethod} IN ('CASH', 'TRANSFER', 'OTHER')`
		)
	]
);

export const cashHandovers = sqliteTable(
	'cash_handovers',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		employeeId: integer('employee_id')
			.notNull()
			.references(() => employees.id),
		amount: integer('amount').notNull(),
		handoverDate: text('handover_date').notNull(),
		note: text('note'),
		attributes: text('attributes').notNull().default('{}'),
		...auditColumns
	},
	(table) => [
		index('cash_handovers_employee_id').on(table.employeeId, table.handoverDate),
		check('cash_handovers_amount', sql`${table.amount} >= 0`)
	]
);

export const notes = sqliteTable(
	'notes',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		entityType: text('entity_type').notNull(),
		entityId: integer('entity_id').notNull(),
		body: text('body').notNull(),
		attributes: text('attributes').notNull().default('{}'),
		...auditColumns
	},
	(table) => [
		index('notes_entity').on(table.entityType, table.entityId),
		check(
			'notes_entity_type',
			sql`${table.entityType} IN ('CONTACT', 'ORDER', 'QUOTE', 'EMPLOYEE', 'PRODUCT', 'PAYROLL_RUN', 'CASH_MOVEMENT')`
		)
	]
);
