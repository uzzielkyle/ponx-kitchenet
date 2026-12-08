import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { SectionTitle } from '@/ui/bits';
import { PayQrSettings } from '@/ui/PayQr';
import { FieldDisplaySettings } from '@/ui/FieldDisplaySettings';
import { ResetPhone } from '@/ui/ResetPhone';
import { getSetting, settingQuery } from '@/db/repos/settings';
import { router } from 'expo-router';
import { RefreshCw, Users } from 'lucide-react-native';
import { Button } from '@/ui/Button';
import { useLiveQuery } from '@/ui/useLive';
import { toManilaInput } from '@/domain/dates';

/** Field More: this phone's settings (display, payment QR codes) and info. Sync lives on its own tab. */
export default function FieldMore() {
	const { data: ls } = useLiveQuery(settingQuery('last_sync_at'));
	const last = ls[0]?.value;
	return (
		<Screen title="More">
			<Button icon={RefreshCw} label="Sync with Main" onPress={() => router.push('/(field)/sync')} />
			{last ? <Txt variant="caption" className="text-muted">Last sync {toManilaInput(last)}</Txt> : <Txt variant="caption" className="text-warning-ink">Not synced yet</Txt>}
			<Button variant="secondary" icon={Users} label="Customers" onPress={() => router.push('/(field)/more/customers')} />
			<SectionTitle>Display</SectionTitle>
			<FieldDisplaySettings />
			<SectionTitle>Payment QR codes</SectionTitle>
			<PayQrSettings />
			<SectionTitle>This phone</SectionTitle>
			<Txt className="text-muted">{getSetting('device_label')} · {getSetting('device_prefix')} · {getSetting('business_name')}</Txt>
			<ResetPhone warning="Erases this Field phone. Anything not yet synced to Main is lost. Sync first." />
		</Screen>
	);
}
