import { useState } from 'react';
import { View } from 'react-native';
import { QrCode, RefreshCw, Wifi } from 'lucide-react-native';
import { PayQrSettings } from '@/ui/PayQr';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Field, SectionTitle } from '@/ui/bits';
import { QrPager } from '@/ui/QrPager';
import { ResetPhone } from '@/ui/ResetPhone';
import { Scanner } from '@/platform/Scanner';
import { fieldSyncAuto, fieldSyncLan, recordQrSync, type LanInfo } from '@/sync/service';
import { sqliteStore } from '@/sync/sqliteStore';
import { getSetting } from '@/db/repos/settings';
import { acceptAnswer, offerBytes } from '@/domain/sync/session';
import { QrCollector, QR_MAX_PAGES, newToken, toQrPages } from '@/domain/sync/codec';
import { toManilaInput } from '@/domain/dates';

type Mode = 'idle' | 'busy' | 'lan-scan' | 'qr-show' | 'qr-scan';

export default function FieldSync() {
	const [mode, setMode] = useState<Mode>('idle');
	const [other, setOther] = useState(false);
	const [log, setLog] = useState<string[]>([]);
	const [pages, setPages] = useState<string[]>([]);
	const [manual, setManual] = useState('');
	const [collector, setCollector] = useState(() => new QrCollector());
	const [progress, setProgress] = useState('');
	const say = (s: string) => setLog((l) => [...l, s]);
	const store = sqliteStore();
	const pending = store.ownRowsAfter(store.cursor(store.mainId).last_seq_acked).length;
	const lastAt = getSetting('last_sync_at');

	const report = (r: { sent: number; applied: number; rejected: unknown[] }, via: string) =>
		say(`Synced over ${via}: sent ${r.sent}, received ${r.applied}${r.rejected.length ? `, ${r.rejected.length} refused` : ''}.`);
	const run = async (fn: () => Promise<void>) => {
		setMode('busy'); setLog([]);
		try { await fn(); } catch (e) { say((e as Error).message); say('Try QR codes instead.'); }
		setMode('idle');
	};
	const auto = () => run(async () => { const r = await fieldSyncAuto(say); report(r, r.via); });
	const lan = (info: LanInfo) => run(async () => { say(`Connecting to ${info.ip}:${info.port}…`); report(await fieldSyncLan(info), 'LAN'); });
	const onLanScan = (text: string) => {
		try {
			const j = JSON.parse(text) as Partial<LanInfo> & { t?: string };
			if (j.t !== 'kn-lan' || !j.ip || !j.port || !j.token) throw new Error();
			// A typed address wins over the code's (emulators reach the host at 10.0.2.2).
			const [ip, port] = manual.trim().split(':');
			void lan({ ip: ip || j.ip, ips: ip ? [] : j.ips, port: Number(port) || j.port, token: j.token });
		} catch { setProgress('That is not the LAN code from the Main phone’s Sync screen.'); }
	};
	const manualLan = () => {
		const [ip, port] = manual.trim().split(':');
		const last = getSetting('lan_last');
		const token = last ? (JSON.parse(last) as LanInfo).token : '';
		if (!ip || !token) return setProgress('Scan the LAN code once first; after that you can type the address.');
		void lan({ ip, port: Number(port) || 47800, token });
	};
	const startQr = () => {
		const p = toQrPages(offerBytes(store, getSetting('pair_key') ?? ''), newToken());
		setLog([]);
		if (p.length > QR_MAX_PAGES) { say('Too much to send by QR codes. Use Nearby or LAN.'); return; }
		setPages(p); setMode('qr-show');
	};
	const onQrScan = (text: string) => {
		try {
			const bytes = collector.add(text);
			setProgress(`Scanned ${collector.have}/${collector.n}`);
			if (!bytes) return;
			const r = acceptAnswer(bytes, store, getSetting('pair_key') ?? '');
			recordQrSync(r);
			report({ sent: 0, applied: r.applied, rejected: r.rejected }, 'QR');
			setMode('idle'); setCollector(new QrCollector()); setProgress('');
		} catch (e) { setProgress((e as Error).message); }
	};

	return (
		<Screen title="Sync" footer={mode === 'idle' || mode === 'busy' ? <Button icon={QrCode} label={mode === 'busy' ? 'Syncing…' : 'Sync with QR'} disabled={mode === 'busy'} onPress={startQr} /> : undefined}>
			<Card className="gap-1">
				<Txt variant="heading">{pending ? `${pending} change${pending === 1 ? '' : 's'} not yet with Main` : 'Main has everything from this phone'}</Txt>
				<Txt className="text-muted">Last sync: {lastAt ? `${toManilaInput(lastAt).replace('T', ' ')} via ${getSetting('last_sync_via')}` : 'never'}</Txt>
			</Card>
			<Txt className="text-muted">On the Main phone open More → Sync first. Then tap Sync with QR and show each other the codes.</Txt>
			{log.map((l, i) => <Txt key={i}>{l}</Txt>)}

			{mode === 'lan-scan' ? (
				<Card className="gap-2">
					<Txt>Connect to the Main phone’s hotspot, then scan the LAN code on its Sync screen.</Txt>
					<Field label="Address (optional)" value={manual} onChangeText={setManual} placeholder="192.168.43.1:47800" autoCapitalize="none" hint="Leave empty to use the code’s address" />
					<Scanner onScan={onLanScan} />
					<Button variant="secondary" label="Connect to address (after one LAN sync)" onPress={manualLan} />
					{progress ? <Txt className="text-warning-ink">{progress}</Txt> : null}
					<Button variant="tertiary" label="Cancel" onPress={() => { setMode('idle'); setProgress(''); }} />
				</Card>
			) : mode === 'qr-show' ? (
				<Card className="gap-2 items-center">
					<Txt>1. On Main: Sync → QR codes. Let it scan these:</Txt>
					<QrPager pages={pages} />
					<Button label="2. Scan Main’s reply" onPress={() => { setMode('qr-scan'); setProgress(''); }} />
					<Button variant="tertiary" label="Cancel" onPress={() => setMode('idle')} />
				</Card>
			) : mode === 'qr-scan' ? (
				<Card className="gap-2">
					<Txt>Scan the codes now on the Main phone.</Txt>
					<Scanner onScan={onQrScan} />
					{progress ? <Txt variant="label">{progress}</Txt> : null}
					<Button variant="tertiary" label="Back" onPress={() => setMode('qr-show')} />
				</Card>
			) : (
				<View className="gap-2">
					<Button variant="tertiary" label={other ? 'Hide other ways' : 'Other ways to sync'} onPress={() => setOther(!other)} />
					{other ? (
						<>
							<Button variant="secondary" icon={RefreshCw} label="Nearby (Bluetooth), then last LAN" disabled={mode === 'busy'} onPress={auto} />
							<Button variant="secondary" icon={Wifi} label="LAN / hotspot" disabled={mode === 'busy'} onPress={() => { setMode('lan-scan'); setProgress(''); }} />
						</>
					) : null}
				</View>
			)}

			<SectionTitle>Payment QR codes</SectionTitle>
			<PayQrSettings />
			<SectionTitle>This phone</SectionTitle>
			<Txt className="text-muted">{getSetting('device_label')} · {getSetting('device_prefix')} · {getSetting('business_name')}</Txt>
			<ResetPhone warning="Erases this Field phone. Anything not yet synced to Main is lost. Sync first." />
		</Screen>
	);
}
