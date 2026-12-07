// Web preview has no device file system: backup/restore run on the phone only.
export const zipSupported = false;
export async function zipDir(): Promise<void> {
	throw new Error('Backup works on the phone app only.');
}
export async function unzipTo(): Promise<void> {
	throw new Error('Restore works on the phone app only.');
}
