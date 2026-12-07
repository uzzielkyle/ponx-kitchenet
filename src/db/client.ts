import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import * as schema from './schema';

export const DB_NAME = 'kitchenet.db';
export let sqlite: SQLiteDatabase = undefined as unknown as SQLiteDatabase;
export let db: ExpoSQLiteDatabase<typeof schema> = undefined as unknown as ExpoSQLiteDatabase<typeof schema>;
export type DB = ExpoSQLiteDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];

let opening: Promise<void> | null = null;
/** Opens the database once. Async because the web worker must load before sync calls work. */
export function initDb(): Promise<void> {
	opening ??= (async () => {
		sqlite = await openDatabaseAsync(DB_NAME, { enableChangeListener: true });
		await sqlite.execAsync('PRAGMA journal_mode = WAL;');
		db = drizzle(sqlite, { schema });
	})();
	return opening;
}
