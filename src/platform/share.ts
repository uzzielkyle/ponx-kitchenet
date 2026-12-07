import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Writes bytes to the cache and opens the Android share sheet. */
export async function shareBytes(name: string, bytes: Uint8Array, mimeType: string): Promise<void> {
	const f = new File(Paths.cache, name);
	if (f.exists) f.delete();
	f.create();
	await f.write(bytes);
	await Sharing.shareAsync(f.uri, { mimeType, dialogTitle: name });
}

export async function shareUri(uri: string, mimeType: string): Promise<void> {
	await Sharing.shareAsync(uri, { mimeType });
}
