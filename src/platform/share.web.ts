/** Web preview: "sharing" downloads the file. */
export async function shareBytes(name: string, bytes: Uint8Array, mimeType: string): Promise<void> {
	const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeType }));
	const a = document.createElement('a');
	a.href = url;
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function shareUri(uri: string): Promise<void> {
	window.open(uri, '_blank');
}
