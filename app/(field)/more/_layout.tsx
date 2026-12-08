import { Stack } from 'expo-router';
import { useFieldHeader } from '@/ui/FieldAccount';

/** Field More: its own stack, so Customers and a customer's page go back naturally. */
export default function Layout() {
	return <Stack screenOptions={useFieldHeader()} />;
}
