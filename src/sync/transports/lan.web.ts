import type { Host, SyncTransport } from './types';

// Web preview has no raw TCP sockets.
export const LAN_PORT = 47800;
export const lanSupported = false;
export async function hostLan(): Promise<Host & { ip: string; ips: string[]; port: number }> {
	throw new Error('LAN sync works on the phone app only.');
}
export async function connectLan(): Promise<SyncTransport> {
	throw new Error('LAN sync works on the phone app only.');
}
