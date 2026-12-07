import type { Host, SyncTransport } from './types';

// Web preview: no Nearby Connections.
export const nearbySupported = false;
export const advertiseName = (mainId: string) => `KN-${mainId.slice(-10)}`;
export async function nearbyReady(): Promise<string | null> { return 'Nearby works on the phone app only.'; }
export async function hostNearby(): Promise<Host> { throw new Error('Nearby works on the phone app only.'); }
export async function connectNearby(): Promise<SyncTransport> { throw new Error('Nearby works on the phone app only.'); }
