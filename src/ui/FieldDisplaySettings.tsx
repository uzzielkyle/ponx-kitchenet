import { Card, Segmented } from './bits';
import { Txt } from './Txt';
import { useLiveQuery } from './useLive';
import { setSetting, settingQuery } from '@/db/repos/settings';

export type SellLayout = 'list' | '2' | '3';

/** Saved on this phone only (never synced). */
export function useSellLayout(): SellLayout {
	const { data } = useLiveQuery(settingQuery('sell_layout'));
	return (data[0]?.value as SellLayout | undefined) ?? '2';
}

/** Field phone: text size for all pages and how dishes show on Sell. */
export function FieldDisplaySettings() {
	const { data: ts } = useLiveQuery(settingQuery('field_text_scale'));
	const layout = useSellLayout();
	return (
		<Card className="gap-2">
			<Txt variant="label">Text size</Txt>
			<Segmented value={ts[0]?.value ?? '1'} onChange={(v: string) => setSetting('field_text_scale', v)}
				options={[{ value: '1', label: 'Normal' }, { value: '1.15', label: 'Large' }, { value: '1.3', label: 'Extra large' }]} />
			<Txt variant="label">Dishes on Sell</Txt>
			<Segmented value={layout} onChange={(v: SellLayout) => setSetting('sell_layout', v)}
				options={[{ value: 'list', label: 'List' }, { value: '2', label: '2 per row' }, { value: '3', label: '3 per row' }]} />
		</Card>
	);
}
