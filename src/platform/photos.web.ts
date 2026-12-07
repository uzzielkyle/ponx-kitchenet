import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

// Web preview: keep the photo inline as a data URI (no file system).
export async function savePhoto(srcUri: string, _id: string, width: number): Promise<string> {
	const ctx = ImageManipulator.manipulate(srcUri);
	if (width > 800) ctx.resize({ width: 800 });
	const out = await (await ctx.renderAsync()).saveAsync({ compress: 0.85, format: SaveFormat.JPEG, base64: true });
	return `data:image/jpeg;base64,${out.base64}`;
}

export async function saveLogo(srcUri: string): Promise<string> {
	const ctx = ImageManipulator.manipulate(srcUri);
	ctx.resize({ width: 600 });
	const out = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.PNG, base64: true });
	return `data:image/png;base64,${out.base64}`;
}

export function photoUri(path: string | null): string | null {
	return path;
}
