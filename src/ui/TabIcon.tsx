import type { LucideIcon } from 'lucide-react-native';
import { useColors } from './useColors';
import { useFieldMode } from './role';

export function TabIcon({ icon: I, focused }: { icon: LucideIcon; focused: boolean }) {
	const c = useColors();
	return <I size={useFieldMode() ? 28 : 24} color={focused ? c.primary : c.muted} strokeWidth={1.75} />;
}
