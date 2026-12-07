import { Directory, File, Paths } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import { reloadAppAsync } from 'expo';
import { sqlite, DB_NAME } from '../db/client';
import { getSetting, setSetting } from '../db/repos/settings';
import { photosDir } from '../platform/photos';
import { zipDir, unzipTo } from '../platform/zip';
import { shareUri } from '../platform/share';
import { todayManila } from '../domain/dates.ts';

const MANIFEST = 'kitchenet-backup.json';
const fsPath = (uri: string) => decodeURI(uri.replace(/^file:\/\//, ''));

function fresh(name: string): Directory {
	const d = new Directory(Paths.cache, name);
	if (d.exists) d.delete();
	d.create();
	return d;
}

async function copyDir(from: Directory, to: Directory) {
	if (!to.exists) to.create();
	for (const f of from.list()) if (f instanceof File) await f.copy(new File(to, f.name));
}

/**
 * Zips a consistent DB snapshot (includes the Main identity and pair keys), all photos and a manifest,
 * then opens the share sheet (e.g. Google Drive).
 */
export async function makeBackup(): Promise<void> {
	const work = fresh('backup');
	const dbCopy = new File(work, DB_NAME);
	sqlite.execSync(`VACUUM INTO '${fsPath(dbCopy.uri).replace(/'/g, "''")}'`);
	if (photosDir().exists) await copyDir(photosDir(), new Directory(work, 'photos'));
	const manifest = new File(work, MANIFEST);
	manifest.create();
	await manifest.write(JSON.stringify({ app: 'kitchenet', version: 1, created_at: new Date().toISOString(), role: getSetting('role'), device_id: getSetting('device_id') }));
	const zip = new File(Paths.cache, `KitcheNet-backup-${todayManila()}.zip`);
	if (zip.exists) zip.delete();
	await zipDir(work.uri, zip.uri);
	work.delete();
	await shareUri(zip.uri, 'application/zip');
	setSetting('last_backup_at', todayManila());
}

/** Lets the user pick a backup zip and checks it. Returns a restore function, or null if cancelled. */
export async function pickBackup(): Promise<{ createdAt: string; restore: () => Promise<void> } | null> {
	const r = await DocumentPicker.getDocumentAsync({ type: ['application/zip', 'application/octet-stream'], copyToCacheDirectory: true });
	const a = r.canceled ? null : r.assets[0];
	if (!a) return null;
	const work = fresh('restore');
	await unzipTo(a.uri, work.uri);
	const mf = new File(work, MANIFEST);
	const db = new File(work, DB_NAME);
	if (!mf.exists || !db.exists) throw new Error('This file is not a KitcheNet backup.');
	const manifest = JSON.parse(mf.textSync()) as { app?: string; created_at?: string };
	if (manifest.app !== 'kitchenet') throw new Error('This file is not a KitcheNet backup.');
	return {
		createdAt: manifest.created_at ?? '',
		restore: async () => {
			const target = new File(`file://${sqlite.databasePath}`);
			sqlite.closeSync();
			for (const ext of ['-wal', '-shm']) {
				const f = new File(`file://${sqlite.databasePath}${ext}`);
				if (f.exists) f.delete();
			}
			if (target.exists) target.delete();
			await db.copy(target);
			const photos = new Directory(work, 'photos');
			if (photos.exists) {
				if (photosDir().exists) photosDir().delete();
				await copyDir(photos, photosDir());
			}
			work.delete();
			await reloadAppAsync('Restored backup');
		},
	};
}
