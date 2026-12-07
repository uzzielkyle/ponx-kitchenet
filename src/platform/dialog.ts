import { Alert } from 'react-native';

/** Asks before a destructive action. Resolves true on confirm. */
export function confirm(title: string, message: string, okLabel = 'OK'): Promise<boolean> {
	return new Promise((resolve) => Alert.alert(title, message, [
		{ text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
		{ text: okLabel, style: 'destructive', onPress: () => resolve(true) },
	], { cancelable: true, onDismiss: () => resolve(false) }));
}

export function notify(title: string, message?: string): void {
	Alert.alert(title, message);
}
