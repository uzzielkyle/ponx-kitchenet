import { sqlite } from '../db/client';

/** Web preview: clear every table, then reload. */
export async function wipePhone(): Promise<void> {
	const tables = await sqlite.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%'");
	for (const t of tables) await sqlite.execAsync(`DELETE FROM "${t.name}"`);
	window.location.reload();
}
