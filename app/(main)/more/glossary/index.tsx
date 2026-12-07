import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { BookOpen, Plus, Star } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt, Money } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, EmptyState, Field, SectionTitle } from '@/ui/bits';
import { DishThumb } from '@/ui/DishThumb';
import { useColors } from '@/ui/useColors';
import { categoriesQuery, dishesQuery } from '@/db/repos/glossary';
import { peso } from '@/domain/money';

export default function Glossary() {
	const { data: cats } = useLiveQuery(categoriesQuery());
	const { data: dishes } = useLiveQuery(dishesQuery());
	const [q, setQ] = useState('');
	const [showArchived, setShowArchived] = useState(false);
	const c = useColors();
	const groups = useMemo(() => {
		const needle = q.trim().toLowerCase();
		return cats.map((cat) => ({
			cat,
			items: dishes.filter((d) => d.category_id === cat.id && d.archived === showArchived && (!needle || d.name.toLowerCase().includes(needle))),
		})).filter((g) => g.items.length);
	}, [cats, dishes, q, showArchived]);

	const add = () => router.push('/(main)/more/glossary/new');
	return (
		<Screen title="Glossary" footer={<Button label="Add dish" icon={Plus} onPress={add} />}>
			<Field label="Search" value={q} onChangeText={setQ} placeholder="Dish name" />
			{dishes.length === 0
				? <EmptyState icon={BookOpen} text="No dishes yet. Add your first dish with its photo and price." />
				: groups.length === 0
					? <Txt className="text-muted py-6 text-center">No dishes match.</Txt>
					: groups.map(({ cat, items }) => (
						<View key={cat.id}>
							<SectionTitle>{cat.name}</SectionTitle>
							<View className="gap-2">
								{items.map((d) => (
									<Card key={d.id} onPress={() => router.push({ pathname: '/(main)/more/glossary/[id]', params: { id: d.id } })} className="p-3">
										<View className="flex-row items-center gap-3">
											<DishThumb path={d.photo_path} />
											<View className="flex-1">
												<View className="flex-row items-center gap-1">
													<Txt variant="heading" numberOfLines={1} className="shrink">{d.name}</Txt>
													{d.is_best_seller ? <Star size={18} color={c.warning} fill={c.warning} accessibilityLabel="Best seller" /> : null}
												</View>
												{d.notes ? <Txt variant="caption" className="text-muted" numberOfLines={1}>{d.notes}</Txt> : null}
											</View>
											<Money>{peso(d.default_price)}</Money>
										</View>
									</Card>
								))}
							</View>
						</View>
					))}
			{dishes.some((d) => d.archived)
				? <Button variant="tertiary" label={showArchived ? 'Show active dishes' : 'Show archived dishes'} onPress={() => setShowArchived(!showArchived)} />
				: null}
		</Screen>
	);
}
