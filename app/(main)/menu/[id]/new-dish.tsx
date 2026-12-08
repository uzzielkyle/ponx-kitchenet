import { useLocalSearchParams } from 'expo-router';
import { DishEditor } from '@/ui/DishEditor';

/** New glossary dish, added straight onto this menu. */
export default function NewDishForMenu() {
	const { id } = useLocalSearchParams<{ id: string }>();
	return <DishEditor id="new" addToMenu={id} />;
}
