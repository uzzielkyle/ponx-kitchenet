import { File } from 'expo-file-system';
import { reloadAppAsync } from 'expo';
import { sqlite } from '../db/client';
import { photosDir } from '../platform/photos';

/** Wipes this phone (after PIN + confirm in the UI) so it can be set up again in another role. */
export async function wipePhone(): Promise<void> {
	const path = sqlite.databasePath;
	sqlite.closeSync();
	for (const ext of ['', '-wal', '-shm']) {
		const f = new File(`file://${path}${ext}`);
		if (f.exists) f.delete();
	}
	if (photosDir().exists) photosDir().delete();
	await reloadAppAsync('Phone reset');
}
