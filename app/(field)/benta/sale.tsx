import { useLocalSearchParams } from 'expo-router';
import { EditSale } from '@/ui/SaleForm';

/** Field: edit one of this phone's walk-ins (opened from Benta). */
export default function FieldEditSale() {
	const { id } = useLocalSearchParams<{ id: string }>();
	return <EditSale orderId={id} />;
}
