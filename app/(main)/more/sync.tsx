import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Radio, ScanLine, Wifi } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, SectionTitle } from '@/ui/bits';
import { QrPager } from '@/ui/QrPager';
import { useColors } from '@/ui/useColors';
import { Scanner } from '@/platform/Scanner';
import { startMainHosting, type LanInfo, type MainEvent } from '@/sync/service';
import { pairKeyFor, sqliteStore } from '@/sync/sqliteStore';
import { answerOffer } from '@/domain/sync/session';
import { QrCollector, QR_MAX_PAGES, newToken, toQrPages } from '@/domain/sync/codec';
import { toManilaInput } from '@/domain/dates';

export default function MainSync() {
	const c = useColors();
	const [events, setEvents] = useState<MainEvent[]>([]);
	const [host, setHost] = useState<{ lan: LanInfo | null; nearby: boolean; problems: string[] } | null>(null);
	const [mode, setMode] = useState<'live' | 'qr'>('live');
	const [collector] = useState(() => new QrCollector());
	const [progress, setProgress] = useState('');
	const [reply, setReply] = useState<string[] | null>(null);
	const push = (e: MainEvent) => setEvents((xs) => [e, ...xs].slice(0, 20));

	useEffect(() => {
		let stop: (() => void) | null = null;
		let live = true;
		startMainHosting(push).then((h) => { if (live) { stop = h.stop; setHost(h); } else h.stop(); }, (e: Error) => push({ at: new Date().toISOString(), ok: false, text: e.message }));
		return () => { live = false; stop?.(); };
	}, []);

	const onScan = (text: string) => {
		try {
			const bytes = collector.add(text);
			setProgress(`Scanned ${collector.have}/${collector.n}`);
			if (!bytes) return;
			const r = answerOffer(bytes, sqliteStore(), sqliteStore(), pairKeyFor);
			const pages = toQrPages(r.reply, newToken());
			push({ at: new Date().toISOString(), ok: true, text: `QR sync: received ${r.applied}${r.rejected.length ? `, refused ${r.rejected.length}` : ''}` });
			setReply(pages.length > QR_MAX_PAGES ? [] : pages);
		} catch (e) { setProgress((e as Error).message); }
	};

	return (
		<Screen title="Sync">
			<Txt className="text-muted">Keep this screen open. Field phones sync by tapping “Sync now”.</Txt>
			<View className="flex-row gap-2">
				<Button className="flex-1" small variant={mode === 'live' ? 'primary' : 'secondary'} label="Nearby / LAN" onPress={() => setMode('live')} />
				<Button className="flex-1" small variant={mode === 'qr' ? 'primary' : 'secondary'} icon={ScanLine} label="QR codes" onPress={() => { setMode('qr'); setReply(null); setProgress(''); }} />
			</View>
			{mode === 'live' ? (
				<>
					<Card className="gap-2">
						<View className="flex-row items-center gap-2"><Radio size={22} color={host?.nearby ? c.primary : c.muted} /><Txt variant="heading">Nearby</Txt></View>
						<Txt className="text-muted">{host === null ? 'Starting…' : host.nearby ? 'Waiting for Field phones (Bluetooth / Wi-Fi Direct).' : 'Not available on this phone.'}</Txt>
					</Card>
					<Card className="gap-2 items-center">
						<View className="flex-row items-center gap-2 self-start"><Wifi size={22} color={host?.lan ? c.primary : c.muted} /><Txt variant="heading">LAN / hotspot</Txt></View>
						{host?.lan ? (
							<>
								<Txt className="text-muted">Turn on this phone’s hotspot and connect the Field phone to it. Then scan:</Txt>
								<QrPager pages={[JSON.stringify({ t: 'kn-lan', ...host.lan })]} size={220} />
								<Txt variant="caption" className="text-muted">{host.lan.ip}:{host.lan.port}</Txt>
							</>
						) : <Txt className="text-muted self-start">{host === null ? 'Starting…' : 'Not available.'}</Txt>}
					</Card>
					{host?.problems.map((p) => <Txt key={p} variant="caption" className="text-warning-ink">{p}</Txt>)}
				</>
			) : reply === null ? (
				<Card className="gap-2">
					<Txt>On the Field phone tap Sync now → Use QR codes, then scan its codes here.</Txt>
					<Scanner onScan={onScan} />
					{progress ? <Txt variant="label">{progress}</Txt> : null}
				</Card>
			) : reply.length === 0 ? (
				<Txt className="text-warning-ink">Too much data for QR codes. Use Nearby or LAN for this sync.</Txt>
			) : (
				<Card className="gap-2 items-center">
					<Txt>Now let the Field phone scan these:</Txt>
					<QrPager pages={reply} size={280} />
					<Button variant="secondary" label="Done" onPress={() => { setReply(null); setProgress(''); }} />
				</Card>
			)}
			<SectionTitle>Recent syncs</SectionTitle>
			{events.length === 0 ? <Txt className="text-muted">None yet.</Txt> : events.map((e, i) => (
				<Txt key={i} variant="caption" className={e.ok ? 'text-text' : 'text-danger-ink'}>{toManilaInput(e.at).slice(11)} · {e.text}</Txt>
			))}
		</Screen>
	);
}
