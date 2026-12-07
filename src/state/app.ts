import { create } from 'zustand';
import { getSetting } from '../db/repos/settings';

type Role = 'main' | 'field' | null;

/** Transient copy of the device role; the DB is the source. */
export const useApp = create<{ role: Role; refresh: () => void }>((set) => ({
	role: null,
	refresh: () => set({ role: (getSetting('role') as Role) ?? null }),
}));
