import { setupMain } from './device';
import { categoriesQuery, saveDish } from './glossary';
import { addDishToMenu, createMenu, menuItemsQuery, toggleHighlight, updateMenu } from './menus';
import { createOrder, setOrderStatus } from './orders';
import { saveCooked } from './capacity';
import { recordPayment } from './payments';
import { addFieldPhone } from './fields';
import { customersQuery, setCustomerContact } from './customers';
import { addDays, fromManilaInput, todayManila } from '../../domain/dates.ts';

// [name, category, price ₱, best seller]
const DISHES: [string, string, number, boolean][] = [
	['Chicken Adobo', 'Ulam', 120, true], ['Pork Sinigang', 'Ulam', 135, false], ['Beef Kaldereta', 'Ulam', 160, true],
	['Pinakbet', 'Ulam', 95, false], ['Lechon Kawali', 'Ulam', 150, false], ['Tapsilog', 'Rice Meals', 110, false],
	['Leche Flan', 'Dessert', 60, true], ['Turon', 'Dessert', 35, false], ['Buko Pandan', 'Dessert', 55, false],
	['Iced Tea', 'Drinks', 25, false], ['Sago’t Gulaman', 'Drinks', 30, false], ['Extra Rice', 'Add-ons', 15, false],
];
const PEOPLE = ['Liza Santos', 'Ben Cruz', 'Ana Reyes', 'Mark Dela Cruz', 'Joy Bautista', 'Rico Garcia', 'Tess Ramos', 'Carlo Mendoza', 'Nina Villanueva', 'Paolo Lim'];

const at = (date: string, hhmm: string) => fromManilaInput(`${date} ${hhmm}`) ?? new Date().toISOString();

/** Fills a fresh phone with a realistic Main setup: yesterday (done, some utang), today (cooked, kulang, Field allocation), tomorrow (draft). PIN 1234. */
export function seedDemo(): void {
	setupMain({ business: "Ponx's KitcheNet", pageName: "Ponx's KitcheNet", contact: '0917 123 4567', pin: '1234' });
	const cats = new Map(categoriesQuery().all().map((c) => [c.name, c.id]));
	const dish = new Map(DISHES.map(([name, cat, price, best]) => [name, saveDish(null, { name, category_id: cats.get(cat)!, default_price: price * 100, is_best_seller: best, photo_path: null, notes: null })]));
	const papa = addFieldPhone('Papa').field_id;

	const today = todayManila();
	const makeMenu = (date: string, names: string[], highlight: string[]) => {
		const id = createMenu(date, '1:1');
		for (const n of names) addDishToMenu(id, dish.get(n)!);
		const items = new Map(menuItemsQuery(id).all().map((i) => [i.name, i.id]));
		for (const h of highlight) toggleHighlight(items.get(h)!);
		return { id, items };
	};
	const order = (menu: { id: string; items: Map<string, string> }, date: string, time: string, who: string, lines: [string, number][], field: string | null = null) =>
		createOrder({ menuId: menu.id, customerName: who, receivedAt: at(date, time), note: '', assignedFieldId: field, lines: lines.map(([n, q]) => ({ menuItemId: menu.items.get(n)!, qty: q })) });
	const pay = (who: string, pesos: number, method: 'cash' | 'gcash' | 'maya', date: string, time: string, orderId: string | null = null) =>
		recordPayment({ customerName: who, amount: pesos * 100, method, reference: method === 'cash' ? '' : `${Math.floor(1e9 + Math.random() * 9e9)}`, paidAt: at(date, time), orderId });

	// Yesterday: delivered, mostly paid, a few utang and one advance.
	const y = addDays(today, -1);
	const ym = makeMenu(y, ['Chicken Adobo', 'Pinakbet', 'Lechon Kawali', 'Turon', 'Iced Tea'], ['Lechon Kawali']);
	updateMenu(ym.id, { status: 'posted' });
	const yo = [
		order(ym, addDays(y, -1), '18:05', PEOPLE[0]!, [['Chicken Adobo', 2], ['Iced Tea', 2]]),
		order(ym, addDays(y, -1), '18:40', PEOPLE[1]!, [['Lechon Kawali', 1], ['Turon', 3]]),
		order(ym, addDays(y, -1), '19:10', PEOPLE[2]!, [['Pinakbet', 2]]),
		order(ym, addDays(y, -1), '19:30', PEOPLE[3]!, [['Chicken Adobo', 1], ['Lechon Kawali', 1]]),
		order(ym, addDays(y, -1), '20:00', PEOPLE[4]!, [['Lechon Kawali', 2], ['Iced Tea', 2]]),
	];
	for (const o of yo) setOrderStatus(o, 'delivered');
	pay(PEOPLE[0]!, 290, 'gcash', y, '11:20', yo[0]);
	pay(PEOPLE[1]!, 200, 'cash', y, '11:45', yo[1]); // partial: 55 left
	pay(PEOPLE[2]!, 190, 'cash', y, '12:10', yo[2]);
	pay(PEOPLE[3]!, 100, 'maya', y, '12:30', yo[3]); // partial: 170 left
	// PEOPLE[4] did not pay: utang 350
	pay(PEOPLE[5]!, 500, 'gcash', y, '17:00'); // advance, credit for today

	// Today: cooked count set, Adobo short → kulang; Papa sells walk-ins and delivers one order.
	const tm = makeMenu(today, ['Chicken Adobo', 'Pork Sinigang', 'Beef Kaldereta', 'Leche Flan', 'Iced Tea', 'Extra Rice'], ['Beef Kaldereta', 'Chicken Adobo']);
	updateMenu(tm.id, { status: 'posted' });
	order(tm, y, '18:02', PEOPLE[5]!, [['Beef Kaldereta', 2], ['Leche Flan', 2]]);
	order(tm, y, '18:15', PEOPLE[0]!, [['Chicken Adobo', 3], ['Extra Rice', 3]]);
	order(tm, y, '18:50', PEOPLE[6]!, [['Pork Sinigang', 2], ['Iced Tea', 2]], papa);
	order(tm, y, '19:20', PEOPLE[7]!, [['Chicken Adobo', 4]]);
	order(tm, y, '19:45', PEOPLE[8]!, [['Chicken Adobo', 3], ['Leche Flan', 1]], papa);
	order(tm, y, '20:30', PEOPLE[9]!, [['Beef Kaldereta', 1], ['Chicken Adobo', 2]]);
	order(tm, today, '07:10', PEOPLE[2]!, [['Pork Sinigang', 1], ['Iced Tea', 1]]);
	const cooked: Record<string, [number, number]> = { 'Chicken Adobo': [12, 3], 'Pork Sinigang': [8, 3], 'Beef Kaldereta': [6, 2], 'Leche Flan': [8, 3], 'Iced Tea': [15, 5], 'Extra Rice': [20, 0] };
	saveCooked(tm.id, [...tm.items].map(([name, id]) => ({ menuItemId: id, capacity: cooked[name]![0], allocations: { [papa]: cooked[name]![1] } })));
	pay(PEOPLE[7]!, 480, 'gcash', today, '08:15');

	// A few customers with optional contact details.
	const byName = new Map(customersQuery().all().map((c) => [c.name, c.id]));
	setCustomerContact(byName.get(PEOPLE[6]!)!, 'Blk 4 Lot 12, Mabini St., near the chapel', '0917 555 0144');
	setCustomerContact(byName.get(PEOPLE[8]!)!, '2F Villanueva Bldg., Rizal Ave.', '');
	setCustomerContact(byName.get(PEOPLE[0]!)!, '', '0998 555 0123');

	// Tomorrow: draft menu.
	const t2 = addDays(today, 1);
	makeMenu(t2, ['Chicken Adobo', 'Tapsilog', 'Pinakbet', 'Buko Pandan', 'Sago’t Gulaman'], ['Tapsilog']);
}
