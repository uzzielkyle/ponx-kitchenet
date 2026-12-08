import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useLiveQuery } from '@/ui/useLive';
import * as Clipboard from 'expo-clipboard';
import { CheckCircle2, ChevronDown, ChevronUp, Copy, Send, Share2, Undo2 } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Choices, Field, Segmented, SectionTitle, Toggle } from '@/ui/bits';
import { useSnack } from '@/ui/snackbar';
import { useColors } from '@/ui/useColors';
import { menuItemsQuery, menusQuery, toLayoutItems, updateMenu } from '@/db/repos/menus';
import { allSettings } from '@/db/repos/settings';
import { getTemplate } from '@/db/repos/captionTemplate';
import { buildVariants, canvasHeight, CANVAS, LAYOUT_NAMES, LAYOUT_STYLES, type Aspect, type LayoutStyle, type Page, type VariantId } from '@/domain/layout';
import { asPattern, PATTERN_NAMES, PATTERNS, THEME_IDS, THEME_NAMES, themeForDate, type Pattern, type ThemeId } from '@/domain/theme';
import { buildCaptions } from '@/domain/caption';
import { collageText } from '@/domain/caption/collageText';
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
	const [texts, setTexts] = useState<{ title: string; tagline: string } | null>(null);
	const [fold, setFold] = useState({ look: false, text: false }); // both start folded (the images come first)
	const draft = texts ?? { title: menu?.title ?? '', tagline: menu?.tagline ?? '' };
	const brand = useMemo(() => menu ? collageText({
		deliveryDate: menu.delivery_date, business: s.business_name ?? '', page: s.page_name ?? '', contact: s.contact_no ?? '',
		settings: { title: s.collage_title, tagline: s.collage_tagline, footer: s.collage_footer },
		post: { title: menu.title, tagline: menu.tagline },
	}) : null, [menu, s]);
	const defaults = useMemo(() => menu ? collageText({
		deliveryDate: menu.delivery_date, business: '', page: '', contact: '',
		settings: { title: s.collage_title, tagline: s.collage_tagline },
	}) : null, [menu, s]);
	const [result, setResult] = useState<{ key: string; images?: { png: Uint8Array; base64: string }[]; error?: string } | null>(null);

	const style = (menu?.style ?? s.collage_style ?? 'hero') as LayoutStyle;
	const autoTheme = menu ? themeForDate(menu.delivery_date) : 'plain';
	const theme = (menu?.theme ?? autoTheme) as ThemeId;
	const pattern = asPattern(menu?.pattern ?? s.collage_pattern);
	const variants = useMemo(() => (menu ? buildVariants(toLayoutItems(rows), menu.aspect, style, { group: menu.group_by_category, titles: menu.show_section_titles, header: menu.show_header }) : []), [rows, menu, style]);
	const variant = variants.find((v) => v.id === variantId) ?? variants[0];
	const captions = useMemo(() => menu && variant ? buildCaptions({
		deliveryDate: menu.delivery_date, showPrice: menu.show_price, business: s.business_name ?? "Ponx's KitcheNet",
		template: getTemplate(), occasion: theme,
		items: rows.map((r) => ({ id: r.id, name: r.name, price: r.price, categoryName: r.category_name, categoryOrder: r.category_order, isBestSeller: r.is_best_seller, isHighlight: r.is_highlight })),
	}, variant.pages.map(pageIds)) : null, [menu, variant, rows, s, theme]);

	// Results are tagged with what they were drawn from, so stale images never show.
	const renderKey = JSON.stringify([variant?.id, style, theme, pattern, menu?.aspect, menu?.show_price, menu?.show_header, menu?.group_by_category, menu?.show_section_titles, brand, rows.map((r) => [r.id, r.price, r.is_highlight, r.photo_path])]);
	const images = result?.key === renderKey ? result.images ?? null : null;
	const error = result?.key === renderKey ? result.error ?? null : null;

	useEffect(() => {
		if (!menu || !variant || !brand) return;
		let live = true;
		const key = renderKey;
		(async () => {
			await loadSkia();
			const { renderCollage } = await import('@/render/collage');
			const out = await renderCollage(variant.pages, {
				aspect: menu.aspect, showPrice: menu.show_price, ...brand, logo: photoUri(s.logo_path || null), theme, pattern,
				photos: new Map(rows.map((r) => [r.id, photoUri(r.photo_path)])),
			});
			if (live) setResult({ key, images: out });
		})().catch((e: unknown) => live && setResult({ key, error: String(e) }));
		return () => { live = false; };
	}, [menu, variant, rows, s, brand, theme, pattern, renderKey]);

	if (!menu || !variant || !captions) return <Screen title="Preview"><Txt className="text-muted">Add dishes to see a preview.</Txt></Screen>;

	const file = (i: number) => `menu-${menu.delivery_date}-${i + 1}of${variant.pages.length}.png`;
	const sharePage = (i: number) => images && shareBytes(file(i), images[i]!.png, 'image/png').catch((e: unknown) => notify('Could not share', String(e)));
	const shareAll = async () => {
		if (!images) return;
		for (let i = 0; i < images.length; i++) await sharePage(i);
		// Not marked posted here: Mom marks it herself after posting (decided 2026-12-08).
	};
	const copy = async (text: string) => { await Clipboard.setStringAsync(text); show('Caption copied'); };
	const ratio = CANVAS.width / canvasHeight(menu.aspect);

	return (
		<Screen title="Preview" footer={<Button label={images && images.length > 1 ? `Share menu (${images.length} images)` : 'Share menu'} icon={Share2} onPress={shareAll} disabled={!images} />}>
			{/* Posting is explicit (decided 2026-12-08): Mom marks it here after posting on Facebook; Undo only before prepared counts. */}
			{menu.status === 'draft' ? (
				<Card className="gap-2 bg-warning-tint border-warning">
					<Txt className="text-warning-ink">Not posted yet. Share it, post it on Facebook, then mark it here.</Txt>
					<Button icon={Send} label="Mark as posted" onPress={() => updateMenu(menu.id, { status: 'posted' })} />
				</Card>
			) : (
				<Card className="flex-row items-center gap-2 bg-success-tint border-success">
					<CheckCircle2 size={22} color={c.success} />
					<Txt className="flex-1 text-success-ink">Posted</Txt>
					{menu.status === 'posted' ? <Button small variant="tertiary" icon={Undo2} label="Undo" onPress={() => updateMenu(menu.id, { status: 'draft' })} /> : null}
				</Card>
			)}
			{variants.length > 1 ? (
				<Segmented value={variant.id} onChange={setVariantId} options={variants.map((v) => ({
					value: v.id, label: `${v.id === 'compact' ? 'Compact' : 'Roomy'} · ${v.pages.length} ${v.pages.length === 1 ? 'post' : 'posts'}`,
				}))} />
			) : <Txt variant="caption" className="text-muted">One layout fits best for this menu.</Txt>}
			<Card className="gap-2">
				<Pressable onPress={() => setFold({ ...fold, look: !fold.look })} accessibilityRole="button" accessibilityState={{ expanded: fold.look }} className="flex-row items-center justify-between min-h-12">
					<View><Txt variant="heading">Look of this post</Txt><Txt variant="caption" className="text-muted">{menu.aspect} · {menu.show_price ? 'prices' : 'no prices'} · {LAYOUT_NAMES[style]} · {THEME_NAMES[theme]}{theme === 'plain' ? ` · ${PATTERN_NAMES[pattern]}` : ''}</Txt></View>
					{fold.look ? <ChevronUp size={22} color={c.muted} /> : <ChevronDown size={22} color={c.muted} />}
				</Pressable>
				{fold.look ? <>
				<Txt variant="label">Size</Txt>
				<Segmented value={menu.aspect} onChange={(aspect: Aspect) => updateMenu(menu.id, { aspect })}
					options={[{ value: '1:1', label: 'Square 1:1' }, { value: '3:4', label: 'Portrait 3:4' }]} />
				<Toggle label="Show prices" value={menu.show_price} onChange={(show_price) => updateMenu(menu.id, { show_price })} />
				<Toggle label="Show header (name and title)" value={menu.show_header} onChange={(show_header) => updateMenu(menu.id, { show_header })} />
				<Toggle label="Group by category" value={menu.group_by_category} onChange={(group_by_category) => updateMenu(menu.id, { group_by_category })} />
				{menu.group_by_category ? <Toggle label="Show category titles" value={menu.show_section_titles} onChange={(show_section_titles) => updateMenu(menu.id, { show_section_titles })} /> : null}
				<Txt variant="label">Layout</Txt>
				<Choices value={style} onChange={(v: LayoutStyle) => updateMenu(menu.id, { style: v })} options={LAYOUT_STYLES.map((v) => ({ value: v, label: LAYOUT_NAMES[v] }))} />
				<Txt variant="label">Occasion</Txt>
				<Choices value={menu.theme ?? 'auto'} onChange={(v: string) => updateMenu(menu.id, { theme: v === 'auto' ? null : v })}
					options={[{ value: 'auto', label: `Auto: ${THEME_NAMES[autoTheme]}` }, ...THEME_IDS.map((v) => ({ value: v, label: THEME_NAMES[v] }))]} />
				{theme === 'plain' ? <>
					<Txt variant="label">Background</Txt>
					<Choices value={pattern} onChange={(v: Pattern) => updateMenu(menu.id, { pattern: v })} options={PATTERNS.map((v) => ({ value: v, label: PATTERN_NAMES[v] }))} />
				</> : null}
				</> : null}
			</Card>
			<Card className="gap-2">
				<Pressable onPress={() => setFold({ ...fold, text: !fold.text })} accessibilityRole="button" accessibilityState={{ expanded: fold.text }} className="flex-row items-center justify-between min-h-12">
					<Txt variant="heading">Text for this post</Txt>
					{fold.text ? <ChevronUp size={22} color={c.muted} /> : <ChevronDown size={22} color={c.muted} />}
				</Pressable>
				{fold.text ? <>
				<Field label="Title" value={draft.title} onChangeText={(title) => setTexts({ ...draft, title })} placeholder={defaults?.title} />
				<Field label="Tagline" value={draft.tagline} onChangeText={(tagline) => setTexts({ ...draft, tagline })} placeholder={defaults?.tagline || 'None'} hint="Leave empty to use the Settings text" />
				{texts ? <Button variant="secondary" label="Update collage" onPress={() => { updateMenu(menu.id, { title: draft.title.trim() || null, tagline: draft.tagline.trim() || null }); setTexts(null); }} /> : null}
				</> : null}
			</Card>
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
		</Screen>
	);
}
