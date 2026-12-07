import { Redirect } from 'expo-router';
import { useApp } from '@/state/app';

export default function Index() {
	const role = useApp((s) => s.role);
	if (role === 'main') return <Redirect href="/(main)/menu" />;
	if (role === 'field') return <Redirect href="/(field)/sell" />;
	return <Redirect href="/setup" />;
}
