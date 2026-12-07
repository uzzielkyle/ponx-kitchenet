import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Card, Field } from './bits';
import { Txt } from './Txt';
import { customersQuery } from '../db/repos/customers';
import { matchNames } from '../domain/names.ts';

/** Customer name input with prefix + fuzzy suggestions. */
export function NameField({ value, onChange, label = 'Customer name' }: { value: string; onChange: (v: string) => void; label?: string }) {
	const { data: people } = useLiveQuery(customersQuery());
	const [focus, setFocus] = useState(false);
	const matches = focus ? matchNames(value, people).filter((p) => p.name !== value) : [];
	return (
		<View>
			<Field label={label} value={value} onChangeText={onChange} onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)} autoCapitalize="words" />
			{matches.length ? (
				<Card className="p-1 mt-1">
					{matches.map((m) => (
						<Pressable key={m.id} onPress={() => { onChange(m.name); setFocus(false); }} className="min-h-12 justify-center px-3 rounded-input active:bg-primary-tint" accessibilityRole="button">
							<Txt>{m.name}</Txt>
						</Pressable>
					))}
				</Card>
			) : null}
		</View>
	);
}
