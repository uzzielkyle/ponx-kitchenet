/**
 * UNVERIFIED ON DEVICE — P0 (2 real phones) was skipped by request.
 * Nearby Connections via expo-nearby-connections 1.x, Strategy P2P_STAR (Main is the hub).
 * The library only exposes sendText, and Nearby BYTES payloads cap near 32 KB, so messages travel
 * as base64 text chunks (codec.toTextChunks) and are reassembled on arrival.
 * If this proves unreliable, replace this file with a small Kotlin Expo module over play-services-nearby;
 * the SyncTransport interface stays the same.
 */
import { PermissionsAndroid, Platform } from 'react-native';
import {
	Strategy, acceptConnection, disconnect, isPlayServicesAvailable, onConnected, onDisconnected, onInvitationReceived,
	onPeerFound, onTextReceived, requestConnection, sendText, startAdvertise, startDiscovery, stopAdvertise, stopDiscovery,
	type Unsubscribe,
} from 'expo-nearby-connections';
import { ChunkReader, newToken, toTextChunks } from '../../domain/sync/codec.ts';
import type { Host, SyncTransport } from './types';

export const nearbySupported = Platform.OS === 'android';
export const advertiseName = (mainId: string) => `KN-${mainId.slice(-10)}`;

/** Runtime permissions Nearby needs; returns the ones the user refused. */
export async function requestNearbyPermissions(): Promise<string[]> {
	if (Platform.OS !== 'android') return [];
	const v = Number(Platform.Version);
	const P = PermissionsAndroid.PERMISSIONS;
	const wanted = [
		...(v >= 31 ? [P.BLUETOOTH_SCAN, P.BLUETOOTH_ADVERTISE, P.BLUETOOTH_CONNECT] : []),
		...(v >= 33 ? [P.NEARBY_WIFI_DEVICES] : []),
		...(v <= 32 ? [P.ACCESS_FINE_LOCATION] : []),
	].filter(Boolean);
	const res = await PermissionsAndroid.requestMultiple(wanted);
	return Object.entries(res).filter(([, s]) => s !== PermissionsAndroid.RESULTS.GRANTED).map(([k]) => k.split('.').pop() ?? k);
}

export async function nearbyReady(): Promise<string | null> {
	if (!nearbySupported) return 'Nearby needs an Android phone.';
	if (!(await isPlayServicesAvailable().catch(() => false))) return 'This phone has no Google Play Services. Use LAN or QR.';
	const denied = await requestNearbyPermissions();
	return denied.length ? `Allow these to use Nearby: ${denied.join(', ')}. Turn on Bluetooth, Wi-Fi and Location too.` : null;
}

function transportFor(peerId: string): SyncTransport {
	const reader = new ChunkReader();
	const subs: Unsubscribe[] = [];
	const closers: ((e?: Error) => void)[] = [];
	subs.push(onDisconnected((d) => { if (d.peerId === peerId) closers.forEach((c) => c()); }));
	return {
		kind: 'nearby',
		async send(bytes) { for (const c of toTextChunks(bytes, newToken())) await sendText(peerId, c); },
		onReceive(cb) {
			subs.push(onTextReceived((d) => {
				if (d.peerId !== peerId) return;
				try { const b = reader.push(d.text); if (b) cb(b); } catch (e) { closers.forEach((c) => c(e as Error)); }
			}));
		},
		onClose: (cb) => closers.push(cb),
		close() { subs.forEach((u) => u()); disconnect(peerId).catch(() => {}); },
	};
}

/** Main: advertise and accept Field phones as they connect. */
export async function hostNearby(mainId: string, onConnection: (t: SyncTransport) => void): Promise<Host> {
	const subs = [
		onInvitationReceived((inv) => { acceptConnection(inv.peerId).catch(() => {}); }),
		onConnected((c) => onConnection(transportFor(c.peerId))),
	];
	await startAdvertise(advertiseName(mainId), Strategy.P2P_STAR);
	return { stop: () => { subs.forEach((u) => u()); stopAdvertise().catch(() => {}); } };
}

/** Field: discover our Main by name, request a connection, resolve when connected. */
export function connectNearby(mainId: string, selfName: string, timeoutMs = 25_000): Promise<SyncTransport> {
	return new Promise((resolve, reject) => {
		const subs: Unsubscribe[] = [];
		const done = (err: Error | null, t?: SyncTransport) => {
			clearTimeout(timer);
			subs.forEach((u) => u());
			stopDiscovery().catch(() => {});
			if (err) reject(err); else resolve(t!);
		};
		const timer = setTimeout(() => done(new Error('Main phone not found nearby. Is its Sync screen open?')), timeoutMs);
		subs.push(onPeerFound((p) => { if (p.name === advertiseName(mainId)) requestConnection(p.peerId).catch((e: Error) => done(e)); }));
		subs.push(onConnected((c) => done(null, transportFor(c.peerId))));
		startDiscovery(selfName, Strategy.P2P_STAR).catch((e: Error) => done(e));
	});
}
