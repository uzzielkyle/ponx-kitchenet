import TcpSocket from 'react-native-tcp-socket';
import { getIpAddressAsync } from 'expo-network';
import { getIpv4AddressesAsync } from '../../../modules/net-addresses';
import { FrameReader, frame } from '../../domain/sync/codec.ts';
import type { Host, SyncTransport } from './types';

export const LAN_PORT = 47800;
export const lanSupported = true;
type Sock = ReturnType<typeof TcpSocket.createConnection>;

function wrap(sock: Sock, skipFirst: ((b: Uint8Array) => boolean) | null): SyncTransport {
	const reader = new FrameReader();
	const rx: ((b: Uint8Array) => void)[] = [];
	const closers: ((e?: Error) => void)[] = [];
	let gate = skipFirst;
	sock.on('data', (d: unknown) => {
		const bytes = typeof d === 'string' ? new TextEncoder().encode(d) : new Uint8Array(d as ArrayBufferLike);
		let frames: Uint8Array[];
		try { frames = reader.push(bytes); } catch (e) { sock.destroy(); closers.forEach((c) => c(e as Error)); return; }
		for (const f of frames) {
			if (gate) { const ok = gate(f); gate = null; if (!ok) { sock.destroy(); return; } continue; }
			rx.forEach((cb) => cb(f));
		}
	});
	sock.on('error', (e: Error) => closers.forEach((c) => c(e)));
	sock.on('close', () => closers.forEach((c) => c()));
	return {
		kind: 'lan',
		send: (b) => new Promise((res, rej) => { sock.write(frame(b), undefined, (e) => (e ? rej(e) : res())); }),
		onReceive: (cb) => rx.push(cb),
		onClose: (cb) => closers.push(cb),
		close: () => sock.destroy(),
	};
}

/**
 * Main: TCP server on the phone's hotspot/Wi-Fi address. The Field phone must send the session token
 * (from the QR) as its first frame; anything else is dropped before the sync protocol even starts.
 */
export async function hostLan(token: string, onConnection: (t: SyncTransport) => void): Promise<Host & { ip: string; ips: string[]; port: number }> {
	const server = TcpSocket.createServer((sock) => {
		const t = wrap(sock as unknown as Sock, (first) => new TextDecoder().decode(first) === token);
		onConnection(t);
	});
	await new Promise<void>((resolve, reject) => {
		server.once('error', reject);
		server.listen({ port: LAN_PORT, host: '0.0.0.0' }, () => resolve());
	});
	// All addresses, hotspot first: the active network (expo-network) is mobile data while the phone is a hotspot.
	const ips = await getIpv4AddressesAsync().catch(() => [] as string[]);
	const ip = ips[0] ?? (await getIpAddressAsync().catch(() => '0.0.0.0'));
	return { ip, ips, port: LAN_PORT, stop: () => server.close() };
}

/** Field: connect to Main's address from its QR (or typed in, e.g. 10.0.2.2:47800 on an emulator). */
export function connectLan(host: string, port: number, token: string): Promise<SyncTransport> {
	return new Promise((resolve, reject) => {
		const sock = TcpSocket.createConnection({ host, port, connectTimeout: 4000 } as never, () => {
			const t = wrap(sock, null);
			t.send(new TextEncoder().encode(token)).then(() => resolve(t), reject);
		});
		sock.once('error', reject);
	});
}
