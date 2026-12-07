import { and, asc, eq, isNull } from 'drizzle-orm';
import { db } from '../client';
import { categories, dishes } from '../schema';
import { stampNew, stampUpdate, nowIso } from './stamp';

export type Category = typeof categories.$inferSelect;
export type Dish = typeof dishes.$inferSelect;

export const SEED_CATEGORIES: Pick<Category, 'name' | 'tier' | 'show_in_collage' | 'is_addon'>[] = [
	{ name: 'Ulam', tier: 'main', show_in_collage: true, is_addon: false },
	{ name: 'Rice Meals', tier: 'main', show_in_collage: true, is_addon: false },
	{ name: 'Dessert', tier: 'side', show_in_collage: true, is_addon: false },
	{ name: 'Drinks', tier: 'side', show_in_collage: true, is_addon: false },
	{ name: 'Add-ons', tier: 'side', show_in_collage: false, is_addon: true },
];

export function seedCategories(): void {
	db.transaction((tx) => {
		if (tx.select().from(categories).limit(1).get()) return;
		SEED_CATEGORIES.forEach((c, i) => tx.insert(categories).values({ ...stampNew(tx), ...c, sort_order: i }).run());
	});
}

export const categoriesQuery = () =>
	db.select().from(categories).where(isNull(categories.deleted_at)).orderBy(asc(categories.sort_order));

export const dishesQuery = () =>
	db.select().from(dishes).where(isNull(dishes.deleted_at)).orderBy(asc(dishes.name));

export function getDish(id: string): Dish | undefined {
	return db.select().from(dishes).where(eq(dishes.id, id)).get();
}

export type DishInput = Pick<Dish, 'name' | 'category_id' | 'default_price' | 'is_best_seller' | 'photo_path' | 'notes'>;

export function saveDish(id: string | null, input: DishInput): string {
	const name = input.name.trim();
	if (!name) throw new Error('Name is required');
	if (!Number.isInteger(input.default_price) || input.default_price < 0) throw new Error('Price must be zero or more');
	return db.transaction((tx) => {
		if (id) {
			tx.update(dishes).set({ ...input, name, ...stampUpdate(tx) }).where(eq(dishes.id, id)).run();
			return id;
		}
		const s = stampNew(tx);
		tx.insert(dishes).values({ ...s, ...input, name }).run();
		return s.id;
	});
}

export function setDishArchived(id: string, archived: boolean): void {
	db.transaction((tx) => tx.update(dishes).set({ archived, ...stampUpdate(tx) }).where(eq(dishes.id, id)).run());
}

export type CategoryInput = Pick<Category, 'name' | 'tier' | 'show_in_collage' | 'is_addon'>;

export function saveCategory(id: string | null, input: CategoryInput): void {
	const name = input.name.trim();
	if (!name) throw new Error('Name is required');
	db.transaction((tx) => {
		if (id) {
			tx.update(categories).set({ ...input, name, ...stampUpdate(tx) }).where(eq(categories.id, id)).run();
			return;
		}
		const last = tx.select().from(categories).orderBy(asc(categories.sort_order)).all().at(-1);
		tx.insert(categories).values({ ...stampNew(tx), ...input, name, sort_order: (last?.sort_order ?? -1) + 1 }).run();
	});
}

/** Moves a category one step up (-1) or down (+1). */
export function moveCategory(id: string, dir: -1 | 1): void {
	db.transaction((tx) => {
		const list = tx.select().from(categories).where(isNull(categories.deleted_at)).orderBy(asc(categories.sort_order)).all();
		const i = list.findIndex((c) => c.id === id);
		const j = i + dir;
		if (i < 0 || j < 0 || j >= list.length) return;
		[list[i], list[j]] = [list[j]!, list[i]!];
		list.forEach((c, k) => {
			if (c.sort_order !== k) tx.update(categories).set({ sort_order: k, ...stampUpdate(tx) }).where(eq(categories.id, c.id)).run();
		});
	});
}

/** Deletes a category only when no live dish uses it. */
export function deleteCategory(id: string): void {
	db.transaction((tx) => {
		const used = tx.select().from(dishes).where(and(eq(dishes.category_id, id), isNull(dishes.deleted_at))).limit(1).get();
		if (used) throw new Error('Move or archive its dishes first');
		tx.update(categories).set({ deleted_at: nowIso(), ...stampUpdate(tx) }).where(eq(categories.id, id)).run();
	});
}
