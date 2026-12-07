import { useState } from 'react';
import { View } from 'react-native';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Button } from '@/ui/Button';
import { Card, Field, Segmented, Toggle } from '@/ui/bits';
import { categoriesQuery, deleteCategory, moveCategory, saveCategory, type Category } from '@/db/repos/glossary';
import { confirm, notify } from '@/platform/dialog';

function CategoryCard({ cat, first, last }: { cat: Category; first: boolean; last: boolean }) {
	const [name, setName] = useState(cat.name);
	const save = (patch: Partial<Category>) => {
		try { saveCategory(cat.id, { name, tier: cat.tier, show_in_collage: cat.show_in_collage, is_addon: cat.is_addon, ...patch }); } catch (e) { notify((e as Error).message); }
	};
	const del = async () => {
		if (!(await confirm(`Delete ${cat.name}?`, 'Only empty categories can be deleted.', 'Delete'))) return;
		try { deleteCategory(cat.id); } catch (e) { notify((e as Error).message); }
	};
	return (
		<Card className="gap-2">
			<Field label="Name" value={name} onChangeText={setName} onBlur={() => name !== cat.name && save({ name })} />
			<Segmented value={cat.tier} onChange={(tier) => save({ tier })} options={[{ value: 'main', label: 'Big tiles' }, { value: 'side', label: 'Small tiles' }]} />
			<Toggle label="Show in collage" value={cat.show_in_collage} onChange={(show_in_collage) => save({ show_in_collage })} />
			<Toggle label="Add-on" hint="Extra rice, sauce and the like" value={cat.is_addon} onChange={(is_addon) => save({ is_addon })} />
			<View className="flex-row gap-2">
				<Button small variant="secondary" icon={ArrowUp} label="" a11y="Move up" disabled={first} onPress={() => moveCategory(cat.id, -1)} />
				<Button small variant="secondary" icon={ArrowDown} label="" a11y="Move down" disabled={last} onPress={() => moveCategory(cat.id, 1)} />
				<View className="flex-1" />
				<Button small variant="destructive" icon={Trash2} label="Delete" onPress={del} />
			</View>
		</Card>
	);
}

export default function Categories() {
	const { data: cats } = useLiveQuery(categoriesQuery());
	const add = () => saveCategory(null, { name: 'New category', tier: 'side', show_in_collage: true, is_addon: false });
	return (
		<Screen title="Categories" footer={<Button label="Add category" icon={Plus} onPress={add} />}>
			{cats.map((cat, i) => <CategoryCard key={cat.id} cat={cat} first={i === 0} last={i === cats.length - 1} />)}
		</Screen>
	);
}
