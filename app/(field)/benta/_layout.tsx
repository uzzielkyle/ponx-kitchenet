import { Stack } from 'expo-router';
import { useFieldHeader } from '@/ui/FieldAccount';

/** Field Benta: its own stack, so Edit sale goes back to the ledger. */
export default function Layout() {
	return <Stack screenOptions={useFieldHeader()} />;
}
