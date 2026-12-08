import { Card, Segmented, Toggle } from './bits';
import { Txt } from './Txt';
import { useLiveQuery } from './useLive';
import { setSetting, settingQuery } from '@/db/repos/settings';

export type SellLayout = 'list' | '2' | '3';

/** Saved on this phone only (never synced). */
export function useSellLayout(): SellLayout {
	const { data } = useLiveQuery(settingQuery('sell_layout'));
	return (data[0]?.value as SellLayout | undefined) ?? '2';
}

/** Sell groups dishes by category unless turned off (decided 2026-12-08). Saved on this phone only. */
export function useSellGroup(): boolean {
	const { data } = useLiveQuery(settingQuery('sell_group'));
	return data[0]?.value !== '0';
}

/** Field phone: text size for all pages and how dishes show on Sell. */
export function FieldDisplaySettings() {
	const { data: ts } = useLiveQuery(settingQuery('field_text_scale'));
	const layout = useSellLayout();
	const group = useSellGroup();
	return (
		<Card className="gap-2">
			<Txt variant="label">Text size</Txt>
			<Segmented value={ts[0]?.value ?? '1'} onChange={(v: string) => setSetting('field_text_scale', v)}
				options={[{ value: '1', label: 'Normal' }, { value: '1.15', label: 'Large' }, { value: '1.3', label: 'Extra large' }]} />
			<Txt variant="label">Dishes on Sell</Txt>
			<Segmented value={layout} onChange={(v: SellLayout) => setSetting('sell_layout', v)}
				options={[{ value: 'list', label: 'List' }, { value: '2', label: '2 per row' }, { value: '3', label: '3 per row' }]} />
			<Toggle label="Group dishes by category on Sell" value={group} onChange={(v) => setSetting('sell_group', v ? '1' : '0')} />
		</Card>
	);
}
