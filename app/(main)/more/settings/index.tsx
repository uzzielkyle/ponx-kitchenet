import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight, DatabaseBackup, KeyRound, LayoutGrid, Upload } from 'lucide-react-native';
import { ResetPhone } from '@/ui/ResetPhone';
import { LogoPicker } from '@/ui/LogoPicker';
import { PayQrSettings } from '@/ui/PayQr';
import { PayMethodsEditor } from '@/ui/PayMethodsEditor';
import { useBrand } from '@/state/brand';
import { COLLAGE_DEFAULTS } from '@/domain/caption/collageText';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Choices, Field, Segmented, SectionTitle } from '@/ui/bits';
import { useColors } from '@/ui/useColors';
import { allSettings, setSetting, getSetting } from '@/db/repos/settings';
import { getTemplate, saveTemplate } from '@/db/repos/captionTemplate';
import { DEFAULT_TEMPLATE } from '@/domain/caption';
import { checkPin, hashPin, validPin } from '@/domain/pin';
import { zipSupported } from '@/platform/zip';
import { confirm, notify } from '@/platform/dialog';
import { useSnack } from '@/ui/snackbar';
import { makeBackup, pickBackup } from '@/services/backup';
import { LAYOUT_NAMES, LAYOUT_STYLES, type Aspect, type LayoutStyle } from '@/domain/layout';
import { DEFAULT_PATTERN, PATTERN_NAMES, PATTERNS, type Pattern } from '@/domain/theme';

export default function Settings() {
	const s0 = allSettings();
	const [f, setF] = useState({
		business_name: s0.business_name ?? '', page_name: s0.page_name ?? '', contact_no: s0.contact_no ?? '',
		collage_title: s0.collage_title ?? COLLAGE_DEFAULTS.title, collage_tagline: s0.collage_tagline ?? COLLAGE_DEFAULTS.tagline, collage_footer: s0.collage_footer ?? COLLAGE_DEFAULTS.footer,
	});
	const [aspect, setAspect] = useState<Aspect>((s0.default_aspect as Aspect) ?? '1:1');
	const [style, setStyle] = useState<LayoutStyle>((s0.collage_style as LayoutStyle) ?? 'hero');
	const [pattern, setPattern] = useState<Pattern>((s0.collage_pattern as Pattern) ?? DEFAULT_PATTERN);
	const [tpl, setTpl] = useState(getTemplate());
	const [pin, setPin] = useState({ old: '', next: '' });
	const [busy, setBusy] = useState(false);
	const c = useColors();
	const show = useSnack((x) => x.show);
	const refreshBrand = useBrand((x) => x.refresh);

	const save = () => {
		(Object.keys(f) as (keyof typeof f)[]).forEach((k) => setSetting(k, f[k].trim()));
		setSetting('default_aspect', aspect);
		setSetting('collage_style', style);
		setSetting('collage_pattern', pattern);
		saveTemplate(tpl);
		refreshBrand();
		show('Settings saved');
	};
	const changePin = () => {
		if (!checkPin(pin.old, getSetting('pin_hash'))) return notify('Current PIN is wrong');
		if (!validPin(pin.next)) return notify('New PIN must be 4 to 6 digits');
		setSetting('pin_hash', hashPin(pin.next));
		setPin({ old: '', next: '' });
		show('PIN changed');
	};
	const backup = async () => {
		setBusy(true);
		try { await makeBackup(); show('Backup ready. Save it to Google Drive.'); } catch (e) { notify('Backup failed', String(e)); } finally { setBusy(false); }
	};
	const restore = async () => {
		if (!checkPin(pin.old, getSetting('pin_hash'))) return notify('Enter your PIN first', 'Type it in "Current PIN" below, then tap Restore again.');
		try {
			const b = await pickBackup();
			if (!b) return;
			if (await confirm('Replace all data on this phone?', `Everything here will be replaced by the backup from ${b.createdAt.slice(0, 10)}. This cannot be undone.`, 'Restore')) await b.restore();
		} catch (e) { notify('Restore failed', String((e as Error).message ?? e)); }
	};
	const link = (label: string, Icon: typeof KeyRound, href: '/(main)/more/settings/categories') => (
		<Card onPress={() => router.push(href)} className="p-3">
			<View className="flex-row items-center gap-3">
				<Icon size={24} color={c.primary} strokeWidth={1.75} />
				<Txt className="flex-1">{label}</Txt>
				<ChevronRight size={20} color={c.muted} />
			</View>
		</Card>
	);

	return (
		<Screen title="Settings" footer={<Button label="Save settings" onPress={save} />}>
			<SectionTitle>Business</SectionTitle>
			<Field label="Business name" value={f.business_name} onChangeText={(v) => setF({ ...f, business_name: v })} />
			<Field label="Facebook page name" value={f.page_name} onChangeText={(v) => setF({ ...f, page_name: v })} />
			<Field label="Contact number" value={f.contact_no} onChangeText={(v) => setF({ ...f, contact_no: v })} keyboardType="phone-pad" />

			<SectionTitle>Collage</SectionTitle>
			<LogoPicker />
			<Field label="Title" value={f.collage_title} onChangeText={(v) => setF({ ...f, collage_title: v })} hint="Each post can change it on its Preview screen" />
			<Field label="Tagline" value={f.collage_tagline} onChangeText={(v) => setF({ ...f, collage_tagline: v })} hint="Small line under the title. Leave empty to hide." />
			<Field label="Footer" value={f.collage_footer} onChangeText={(v) => setF({ ...f, collage_footer: v })} />
			<Txt variant="caption" className="text-muted">You can use {'{weekday}'} {'{date}'} {'{business}'} {'{page}'} {'{contact}'}.</Txt>
			<Txt variant="label">Default layout</Txt>
			<Choices value={style} onChange={setStyle} options={LAYOUT_STYLES.map((v) => ({ value: v, label: LAYOUT_NAMES[v] }))} />
			<Txt variant="label">Everyday background</Txt>
			<Choices value={pattern} onChange={setPattern} options={PATTERNS.map((v) => ({ value: v, label: PATTERN_NAMES[v] }))} />
			<Txt variant="caption" className="text-muted">Holidays get their own theme automatically. Each post can change its layout, occasion and background on its Preview screen.</Txt>
			<Txt variant="label">Default collage shape</Txt>
			<Segmented value={aspect} onChange={setAspect} options={[{ value: '1:1', label: 'Square 1:1' }, { value: '3:4', label: 'Portrait 3:4' }]} />
			{link('Categories', LayoutGrid, '/(main)/more/settings/categories')}

			<SectionTitle right={<Button small variant="tertiary" label="Reset" onPress={() => setTpl(DEFAULT_TEMPLATE)} />}>Caption template</SectionTitle>
			<Txt variant="caption" className="text-muted">Use {'{weekday}'} {'{date}'} {'{business}'}; dish lines use {'{name}'} {'{star}'} {'{price}'}.</Txt>
			<Field label="Greeting" value={tpl.header} onChangeText={(header) => setTpl({ ...tpl, header })} multiline />
			<Field label="Dish line" value={tpl.item} onChangeText={(item) => setTpl({ ...tpl, item })} />
			<Field label="Closing" value={tpl.footer} onChangeText={(footer) => setTpl({ ...tpl, footer })} multiline />

			<SectionTitle>Payment methods</SectionTitle>
			<PayMethodsEditor />
			<SectionTitle>Payment QR codes</SectionTitle>
			<PayQrSettings />
			<SectionTitle>Backup</SectionTitle>
			<Txt variant="caption" className="text-muted">Last backup: {s0.last_backup_at ?? 'never'}. Without a backup, a lost phone loses everything.</Txt>
			{zipSupported ? (
				<View className="gap-2">
					<Button variant="secondary" icon={Upload} label={busy ? 'Making backup…' : 'Back up now'} onPress={backup} disabled={busy} />
					<Button variant="destructive" icon={DatabaseBackup} label="Restore from backup" onPress={restore} />
				</View>
			) : <Txt className="text-muted">Backup and restore work on the phone app only.</Txt>}

			<SectionTitle>PIN</SectionTitle>
			<Field label="Current PIN" value={pin.old} onChangeText={(old) => setPin({ ...pin, old })} keyboardType="number-pad" secureTextEntry maxLength={6} />
			<Field label="New PIN" value={pin.next} onChangeText={(next) => setPin({ ...pin, next })} keyboardType="number-pad" secureTextEntry maxLength={6} />
			<Button variant="secondary" icon={KeyRound} label="Change PIN" onPress={changePin} />

			<SectionTitle>Erase phone</SectionTitle>
			<ResetPhone warning="Erases every menu, order, bayad and photo on this phone. Make a backup first." />
		</Screen>
	);
}
