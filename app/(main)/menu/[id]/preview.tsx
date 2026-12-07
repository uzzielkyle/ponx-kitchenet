import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import * as Clipboard from 'expo-clipboard';
import { Copy, Share2 } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Segmented, SectionTitle } from '@/ui/bits';
import { useSnack } from '@/ui/snackbar';
import { useColors } from '@/ui/useColors';
import { menuItemsQuery, menusQuery, toLayoutItems, updateMenu } from '@/db/repos/menus';
import { allSettings } from '@/db/repos/settings';
import { getTemplate } from '@/db/repos/captionTemplate';
import { buildVariants, canvasHeight, CANVAS, type Page, type VariantId } from '@/domain/layout';
import { buildCaptions } from '@/domain/caption';
import { photoUri } from '@/platform/photos';
import { loadSkia } from '@/platform/skia';
import { shareBytes } from '@/platform/share';
import { notify } from '@/platform/dialog';

const pageIds = (p: Page) => [...p.highlights, ...p.sections.flatMap((s) => s.tiles)].map((t) => t.item.id);

export default function Preview() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const { data: menus } = useLiveQuery(menusQuery());
	const menu = menus.find((m) => m.id === id);
	const { data: rows } = useLiveQuery(menuItemsQuery(id), [id]);
	const s = useMemo(() => allSettings(), []);
	const c = useColors();
	const show = useSnack((x) => x.show);
	const [variantId, setVariantId] = useState<VariantId>('compact');
	const [result, setResult] = useState<{ key: string; images?: { png: Uint8Array; base64: string }[]; error?: string } | null>(null);

	const variants = useMemo(() => (menu ? buildVariants(toLayoutItems(rows), menu.aspect) : []), [rows, menu]);
	const variant = variants.find((v) => v.id === variantId) ?? variants[0];
	const captions = useMemo(() => menu && variant ? buildCaptions({
		deliveryDate: menu.delivery_date, showPrice: menu.show_price, business: s.business_name ?? "Ponx's KitcheNet", cutoff: s.order_cutoff,
		template: getTemplate(),
		items: rows.map((r) => ({ id: r.id, name: r.name, price: r.price, categoryName: r.category_name, categoryOrder: r.category_order, isBestSeller: r.is_best_seller, isHighlight: r.is_highlight })),
	}, variant.pages.map(pageIds)) : null, [menu, variant, rows, s]);

	// Results are tagged with what they were drawn from, so stale images never show.
	const renderKey = JSON.stringify([variant?.id, menu?.aspect, menu?.show_price, rows.map((r) => [r.id, r.price, r.is_highlight, r.photo_path])]);
	const images = result?.key === renderKey ? result.images ?? null : null;
	const error = result?.key === renderKey ? result.error ?? null : null;

	useEffect(() => {
		if (!menu || !variant) return;
		let live = true;
		const key = renderKey;
		(async () => {
			await loadSkia();
			const { renderCollage } = await import('@/render/collage');
			const out = await renderCollage(variant.pages, {
				aspect: menu.aspect, deliveryDate: menu.delivery_date, showPrice: menu.show_price,
				pageName: s.page_name ?? '', contact: s.contact_no ?? '', cutoff: s.order_cutoff ?? '',
				photos: new Map(rows.map((r) => [r.id, photoUri(r.photo_path)])),
			});
			if (live) setResult({ key, images: out });
		})().catch((e: unknown) => live && setResult({ key, error: String(e) }));
		return () => { live = false; };
	}, [menu, variant, rows, s, renderKey]);

	if (!menu || !variant || !captions) return <Screen title="Preview"><Txt className="text-muted">Add dishes to see a preview.</Txt></Screen>;

	const file = (i: number) => `menu-${menu.delivery_date}-${i + 1}of${variant.pages.length}.png`;
	const sharePage = (i: number) => images && shareBytes(file(i), images[i]!.png, 'image/png').catch((e: unknown) => notify('Could not share', String(e)));
	const shareAll = async () => {
		if (!images) return;
		for (let i = 0; i < images.length; i++) await sharePage(i);
		if (menu.status === 'draft') updateMenu(menu.id, { status: 'posted' });
	};
	const copy = async (text: string) => { await Clipboard.setStringAsync(text); show('Caption copied'); };
	const ratio = CANVAS.width / canvasHeight(menu.aspect);

	return (
		<Screen title="Preview" footer={<Button label={images && images.length > 1 ? `Share menu (${images.length} images)` : 'Share menu'} icon={Share2} onPress={shareAll} disabled={!images} />}>
			{variants.length > 1 ? (
				<Segmented value={variant.id} onChange={setVariantId} options={variants.map((v) => ({
					value: v.id, label: `${v.id === 'compact' ? 'Compact' : 'Roomy'} · ${v.pages.length} ${v.pages.length === 1 ? 'post' : 'posts'}`,
				}))} />
			) : <Txt variant="caption" className="text-muted">One layout fits best for this menu.</Txt>}
			{error ? <Txt className="text-danger-ink">Could not draw the collage: {error}</Txt> : null}
			{!images && !error ? <View className="py-12 items-center gap-2"><ActivityIndicator color={c.primary} /><Txt className="text-muted">Drawing…</Txt></View> : null}
			{images?.map((img, i) => (
				<Card key={i} className="p-2 gap-2">
					<Image source={{ uri: `data:image/png;base64,${img.base64}` }} style={{ width: '100%', aspectRatio: ratio, borderRadius: 12 }} accessibilityLabel={`Collage page ${i + 1}`} />
					<View className="flex-row gap-2">
						<Button className="flex-1" small variant="secondary" icon={Share2} label={`Share page ${i + 1}`} onPress={() => sharePage(i)} />
						{images.length > 1 ? <Button className="flex-1" small variant="secondary" icon={Copy} label="Copy page caption" onPress={() => copy(captions.pages[i]!)} /> : null}
					</View>
				</Card>
			))}
			<SectionTitle right={<Button small variant="tertiary" icon={Copy} label="Copy caption" onPress={() => copy(captions.full)} />}>Caption</SectionTitle>
			<Card><Txt selectable>{captions.full}</Txt></Card>
			{menu.status === 'draft' ? <Button variant="tertiary" label="Mark as posted" onPress={() => updateMenu(menu.id, { status: 'posted' })} /> : null}
		</Screen>
	);
}
