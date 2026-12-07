import { useColorScheme } from 'react-native';
import { palette } from '../theme/tokens';

/** Resolved colors for props that can't take classNames (icons, Skia, placeholders). */
export function useColors() {
	return palette[useColorScheme() === 'dark' ? 'dark' : 'light'];
}
