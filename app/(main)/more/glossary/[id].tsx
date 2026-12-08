import { useLocalSearchParams } from 'expo-router';
import { DishEditor } from '@/ui/DishEditor';

export default function DishEdit() {
	const { id } = useLocalSearchParams<{ id: string }>();
	return <DishEditor id={id} />;
}
