import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { create } from 'zustand';
import { Txt } from './Txt';

interface Snack { text: string; undo?: () => void; key: number }
export const useSnack = create<{ snack: Snack | null; show: (text: string, undo?: () => void) => void; hide: () => void }>((set) => ({
	snack: null,
	show: (text, undo) => set({ snack: { text, undo, key: Date.now() } }),
	hide: () => set({ snack: null }),
}));

export function Snackbar() {
	const { snack, hide } = useSnack();
	useEffect(() => {
		if (!snack) return;
		const t = setTimeout(hide, 5000);
		return () => clearTimeout(t);
	}, [snack, hide]);
	if (!snack) return null;
	return (
		<View pointerEvents="box-none" className="absolute left-4 right-4 bottom-20">
			<View className="bg-text rounded-input px-4 min-h-12 flex-row items-center justify-between gap-3">
				<Txt variant="label" className="text-bg flex-1">{snack.text}</Txt>
				{snack.undo ? (
					<Pressable accessibilityRole="button" className="min-h-12 justify-center px-2" onPress={() => { snack.undo?.(); hide(); }}>
						<Txt variant="label" className="text-primary-tint font-semibold">Undo</Txt>
					</Pressable>
				) : null}
			</View>
		</View>
	);
}
