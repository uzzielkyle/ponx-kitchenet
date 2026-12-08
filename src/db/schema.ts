import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

/** Columns every syncable row carries (instructions §2). */
const sync = {
	id: text('id').primaryKey(), // UUIDv7
	origin_device_id: text('origin_device_id').notNull(),
	seq: integer('seq').notNull(),
	updated_at: text('updated_at').notNull(), // display only; never used for ordering
	deleted_at: text('deleted_at'),
};
const bool = (name: string) => integer(name, { mode: 'boolean' }).notNull().default(false);

// ---- local (never synced) ----
export const settings = sqliteTable('settings', {
	key: text('key').primaryKey(),
	value: text('value').notNull(),
});
export const devices = sqliteTable('devices', {
	id: text('id').primaryKey(),
	label: text('label').notNull(),
	role: text('role', { enum: ['main', 'field'] }).notNull(),
	pair_key: text('pair_key').notNull(),
	paired_at: text('paired_at').notNull(),
	revoked_at: text('revoked_at'),
});
export const peer_cursors = sqliteTable('peer_cursors', {
	peer_id: text('peer_id').primaryKey(),
	last_seq_received: integer('last_seq_received').notNull().default(0),
	last_seq_acked: integer('last_seq_acked').notNull().default(0),
});

// ---- Main-owned ----
export const categories = sqliteTable('categories', {
	...sync,
	name: text('name').notNull(),
	sort_order: integer('sort_order').notNull(),
	tier: text('tier', { enum: ['main', 'side'] }).notNull(),
	show_in_collage: bool('show_in_collage'),
	is_addon: bool('is_addon'),
});
export const dishes = sqliteTable('dishes', {
	...sync,
	name: text('name').notNull(),
	category_id: text('category_id').notNull(),
	default_price: integer('default_price').notNull(), // centavos
	is_best_seller: bool('is_best_seller'),
	photo_path: text('photo_path'), // relative to the document dir, e.g. photos/<id>.jpg
	notes: text('notes'),
	archived: bool('archived'),
});
export const menus = sqliteTable('menus', {
	...sync,
	delivery_date: text('delivery_date').notNull(), // YYYY-MM-DD
	aspect: text('aspect', { enum: ['1:1', '3:4'] }).notNull(),
	status: text('status', { enum: ['draft', 'posted', 'capacity_set', 'closed'] }).notNull(),
	show_price: bool('show_price'),
	title: text('title'), // collage title for this post; null = Settings default
	tagline: text('tagline'), // collage tagline for this post; null = Settings default
	style: text('style'), // LayoutStyle; null = Settings default
	theme: text('theme'), // ThemeId; null = auto from the delivery date
	pattern: text('pattern'), // everyday background; null = Settings default
	// Post layout switches (decided 2026-12-08), on unless turned off.
	group_by_category: integer('group_by_category', { mode: 'boolean' }).notNull().default(true),
	show_section_titles: integer('show_section_titles', { mode: 'boolean' }).notNull().default(true),
	show_header: integer('show_header', { mode: 'boolean' }).notNull().default(true),
});
export const menu_items = sqliteTable('menu_items', {
	...sync,
	menu_id: text('menu_id').notNull(),
	dish_id: text('dish_id').notNull(),
	price: integer('price').notNull(),
	is_highlight: bool('is_highlight'),
	capacity: integer('capacity'), // NULL = TBD
	sort_order: integer('sort_order').notNull(),
}, (t) => [index('menu_items_menu').on(t.menu_id)]);
export const allocations = sqliteTable('allocations', {
	...sync,
	menu_item_id: text('menu_item_id').notNull(),
	field_id: text('field_id').notNull(),
	qty: integer('qty').notNull(),
});
export const customers = sqliteTable('customers', {
	...sync,
	name: text('name').notNull(),
	name_normalized: text('name_normalized').notNull(),
	merged_into_id: text('merged_into_id'),
	address: text('address'), // optional
	phone: text('phone'), // optional
});
export const corrections = sqliteTable('corrections', {
	...sync,
	target_table: text('target_table').notNull(),
	target_id: text('target_id').notNull(),
	kind: text('kind', { enum: ['void', 'adjust', 'merge', 'opening'] }).notNull(),
	amount: integer('amount'), // centavos, for 'adjust' (+ charge, - credit)
	into_id: text('into_id'), // for 'merge'
	effective_at: text('effective_at'), // for 'opening': the date the old balance was as of
	reason: text('reason'),
});
/** Payment methods Mom offers (Settings); every phone gets the list. payments.method holds `code`. */
export const pay_methods = sqliteTable('pay_methods', {
	...sync,
	code: text('code').notNull(), // 'cash', 'gcash', or a new row's id
	label: text('label').notNull(),
	sort_order: integer('sort_order').notNull(),
	archived: bool('archived'),
});
export const shift_closes = sqliteTable('shift_closes', {
	...sync,
	field_id: text('field_id').notNull(),
	menu_id: text('menu_id').notNull(),
	summary_json: text('summary_json').notNull(),
	accepted_at: text('accepted_at'),
});

// ---- owned by whoever created them (online orders: Main; walk-ins: Field) ----
export const orders = sqliteTable('orders', {
	...sync,
	number: text('number').notNull(),
	menu_id: text('menu_id').notNull(),
	customer_id: text('customer_id'),
	source: text('source', { enum: ['online', 'walkin'] }).notNull(),
	received_at: text('received_at').notNull(), // ISO; editable; FCFS key
	note: text('note'),
	assigned_field_id: text('assigned_field_id'),
	status: text('status', { enum: ['open', 'delivered', 'cancelled'] }).notNull(),
	audited_at: text('audited_at'), // Main-local, never synced
}, (t) => [index('orders_menu').on(t.menu_id)]);
export const order_lines = sqliteTable('order_lines', {
	...sync,
	order_id: text('order_id').notNull(),
	menu_item_id: text('menu_item_id').notNull(),
	qty: integer('qty').notNull(),
	unit_price: integer('unit_price').notNull(),
	filled_qty: integer('filled_qty'),
	resolution: text('resolution', { enum: ['replaced', 'reduced', 'removed'] }),
	replaced_by_line_id: text('replaced_by_line_id'),
	audited_at: text('audited_at'), // Main-local, never synced (Field +/− change lines on pre-orders)
}, (t) => [index('order_lines_order').on(t.order_id)]);
export const payments = sqliteTable('payments', {
	...sync,
	number: text('number').notNull(),
	customer_id: text('customer_id').notNull(),
	order_id: text('order_id'),
	amount: integer('amount').notNull(),
	method: text('method').notNull(), // pay_methods.code (older rows: 'maya', 'other')
	reference: text('reference'),
	paid_at: text('paid_at').notNull(),
	audited_at: text('audited_at'), // Main-local, never synced
});
export const delivery_events = sqliteTable('delivery_events', {
	...sync,
	order_id: text('order_id').notNull(),
	field_id: text('field_id').notNull(),
	kind: text('kind', { enum: ['delivered'] }).notNull(),
	at: text('at').notNull(),
	audited_at: text('audited_at'), // Main-local, never synced
});

/** Every table that travels in a sync batch, keyed by its wire name. */
export const syncTables = {
	categories, dishes, menus, menu_items, allocations, customers, corrections, shift_closes, pay_methods,
	orders, order_lines, payments, delivery_events,
} as const;
export type SyncTableName = keyof typeof syncTables;
