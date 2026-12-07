import { create } from 'zustand';
import { getSetting } from '../db/repos/settings';
import { photoUri } from '../platform/photos';

/** Business name + logo for app screens; refreshed at boot and when Settings change. */
export const useBrand = create<{ business: string; logo: string | null; refresh: () => void }>((set) => ({
	business: '',
	logo: null,
	refresh: () => set({ business: getSetting('business_name') ?? '', logo: photoUri(getSetting('logo_path') ?? null) }),
}));
