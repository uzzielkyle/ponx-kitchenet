import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import * as ImagePicker from 'expo-image-picker';
import { Camera, ImagePlus } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Field, Toggle, Choices } from '@/ui/bits';
import { DishThumb } from '@/ui/DishThumb';
import { categoriesQuery, getDish, saveDish, setDishArchived } from '@/db/repos/glossary';
import { addDishToMenu, dishPriceHistoryQuery, priceChanges } from '@/db/repos/menus';
import { peso, shortDate } from '@/domain/money';
import { savePhoto } from '@/platform/photos';
import { parsePeso, centavosToInput } from '@/domain/money.parse';
import { notify } from '@/platform/dialog';
import { useSnack } from '@/ui/snackbar';

/** Glossary dish editor. With `addToMenu`, a new dish is also put on that menu (decided 2026-12-08). */
export function DishEditor({ id, addToMenu }: { id: string; addToMenu?: string }) {
	const existing = id !== 'new' ? getDish(id) : undefined;
	const { data: cats } = useLiveQuery(categoriesQuery());
	const [f, setF] = useState({
		name: existing?.name ?? '',
		category_id: existing?.category_id ?? '',
		price: existing ? centavosToInput(existing.default_price) : '',
		is_best_seller: existing?.is_best_seller ?? false,
		photo_path: existing?.photo_path ?? null,
		notes: existing?.notes ?? '',
	});
	const [busy, setBusy] = useState(false);
	const { data: history } = useLiveQuery(dishPriceHistoryQuery(id), [id]);
	const changes = priceChanges(history);
	const show = useSnack((s) => s.show);
	const categoryId = f.category_id || cats[0]?.id || '';

	const pick = async (camera: boolean) => {
		const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 };
		if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return notify('Camera permission is off', 'Turn it on in Android Settings → Apps.');
		const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
		const a = r.canceled ? null : r.assets[0];
		if (!a) return;
		setBusy(true);
		try {
			setF({ ...f, photo_path: await savePhoto(a.uri, id, a.width) });
		} catch (e) {
			notify('Could not save photo', String(e));
		} finally {
			setBusy(false);
		}
	};

	const save = () => {
		const price = parsePeso(f.price);
		if (price === null) return notify('Enter a valid price', 'Example: 120 or 99.50');
		try {
			const dishId = saveDish(existing?.id ?? null, { name: f.name, category_id: categoryId, default_price: price, is_best_seller: f.is_best_seller, photo_path: f.photo_path, notes: f.notes.trim() || null });
			if (addToMenu) { addDishToMenu(addToMenu, dishId); show(`${f.name.trim()} added to the menu and the glossary`); }
			router.back();
		} catch (e) {
			notify(String((e as Error).message));
		}
	};

	const archive = () => {
		if (!existing) return;
		const to = !existing.archived;
		setDishArchived(existing.id, to);
		show(to ? `${existing.name} archived` : `${existing.name} restored`, () => setDishArchived(existing.id, !to));
		router.back();
	};

	return (
		<Screen title={existing ? 'Edit dish' : addToMenu ? 'New dish for this menu' : 'New dish'} footer={<Button label="Save dish" onPress={save} disabled={busy} />}>
			<View className="flex-row gap-4 items-center">
				<DishThumb path={f.photo_path} size={112} />
				<View className="flex-1 gap-2">
					<Button variant="secondary" small icon={Camera} label="Take photo" onPress={() => pick(true)} disabled={busy} />
					<Button variant="secondary" small icon={ImagePlus} label="From gallery" onPress={() => pick(false)} disabled={busy} />
				</View>
			</View>
			<Field label="Name" value={f.name} onChangeText={(name) => setF({ ...f, name })} placeholder="Chicken Adobo" />
			<Txt variant="label">Category</Txt>
			<Choices value={categoryId} options={cats.map((cat) => ({ value: cat.id, label: cat.name }))} onChange={(v) => setF({ ...f, category_id: v })} />
			<Field label="Default price (₱)" value={f.price} onChangeText={(price) => setF({ ...f, price })} keyboardType="decimal-pad" placeholder="120" />
			<Toggle label="Best seller" hint="Shows a ★ and goes first in its section" value={f.is_best_seller} onChange={(v) => setF({ ...f, is_best_seller: v })} />
			<Field label="Notes" value={f.notes} onChangeText={(notes) => setF({ ...f, notes })} placeholder="Optional" multiline />
			{existing && changes.length ? (
				<View className="gap-1">
					<Txt variant="label">Price history</Txt>
					<Txt variant="caption" className="text-muted">Each menu keeps the price it was posted with; changing the price here only affects new menus.</Txt>
					{changes.map((h) => (
						<View key={h.date} className="flex-row justify-between"><Txt>{shortDate(h.date)}</Txt><Txt style={{ fontVariant: ['tabular-nums'] }}>{peso(h.price)}</Txt></View>
					))}
				</View>
			) : null}
			{existing ? <Button variant="destructive" label={existing.archived ? 'Restore dish' : 'Archive dish'} onPress={archive} /> : null}
		</Screen>
	);
}
