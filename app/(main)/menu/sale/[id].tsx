import { useLocalSearchParams } from 'expo-router';
import { EditSale } from '@/ui/SaleForm';

/** Edit a walk-in sale from Benta (inside this tab, so Back returns there). */
export default function MainEditSale() {
	const { id } = useLocalSearchParams<{ id: string }>();
	return <EditSale orderId={id} />;
}
