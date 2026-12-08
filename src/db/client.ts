import { Platform } from 'react-native';
import { deleteDatabaseAsync, openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import migrations from '../../drizzle/migrations';
import * as schema from './schema';

export const DB_NAME = 'kitchenet.db';
export let sqlite: SQLiteDatabase = undefined as unknown as SQLiteDatabase;
export let db: ExpoSQLiteDatabase<typeof schema> = undefined as unknown as ExpoSQLiteDatabase<typeof schema>;
export type DB = ExpoSQLiteDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];

let opening: Promise<void> | null = null;
/**
 * Opens and migrates the database once. Async because the web worker must load before sync calls work.
 * Migrating here (not in a hook) keeps it single-run: React dev mode runs effects twice and two
 * concurrent migrations collide ("Failed to run the query CREATE TABLE __drizzle_migrations").
 */
export function initDb(): Promise<void> {
	opening ??= (async () => {
		// Dev web preview only: open the page with ?reset to wipe this browser's database and start over.
		if (__DEV__ && Platform.OS === 'web' && new URLSearchParams(window.location.search).has('reset')) {
			await deleteDatabaseAsync(DB_NAME).catch(() => undefined); // nothing to delete is fine
			window.history.replaceState(null, '', window.location.pathname); // a reload must not wipe again
		}
		sqlite = await openDatabaseAsync(DB_NAME, { enableChangeListener: true });
		await sqlite.execAsync('PRAGMA journal_mode = WAL;');
		db = drizzle(sqlite, { schema });
		await migrate(db, migrations);
	})();
	return opening;
}
