import { File, Directory, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const dir = () => new Directory(Paths.document, 'photos');

/** Resizes to max 1600px JPEG 0.85 and stores it under documents/photos. Returns the relative path. */
export async function savePhoto(srcUri: string, id: string, width: number): Promise<string> {
	const ctx = ImageManipulator.manipulate(srcUri);
	if (width > 1600) ctx.resize({ width: 1600 });
	const out = await (await ctx.renderAsync()).saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
	if (!dir().exists) dir().create();
	const name = `${id}-${Date.now()}.jpg`;
	await new File(out.uri).copy(new File(dir(), name));
	return `photos/${name}`;
}

/** Business logo: PNG (keeps transparency), max 600px, in documents/photos so backups include it. */
export async function saveLogo(srcUri: string): Promise<string> {
	const ctx = ImageManipulator.manipulate(srcUri);
	ctx.resize({ width: 600 });
	const out = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.PNG });
	if (!dir().exists) dir().create();
	const name = `logo-${Date.now()}.png`;
	await new File(out.uri).copy(new File(dir(), name));
	return `photos/${name}`;
}

export function photoUri(path: string | null): string | null {
	return path ? new File(Paths.document, path).uri : null;
}

export function photosDir(): Directory {
	return dir();
}
