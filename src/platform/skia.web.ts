import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';

let p: Promise<void> | null = null;
/** Loads CanvasKit (public/canvaskit.wasm) once; call before importing modules that use Skia. */
export function loadSkia(): Promise<void> {
	p ??= LoadSkiaWeb({ locateFile: (f: string) => `/${f}` });
	return p;
}
