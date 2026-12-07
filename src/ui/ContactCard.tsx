import { useState } from 'react';
import { Linking } from 'react-native';
import { Phone } from 'lucide-react-native';
import { Card, Field } from './bits';
import { Button } from './Button';
import { Txt } from './Txt';
import { setCustomerContact, type Customer } from '../db/repos/customers';
import { notify } from '../platform/dialog';
import { useSnack } from './snackbar';

/** Optional address + phone for a customer (names stay required). */
export function ContactCard({ customer }: { customer: Customer }) {
	const [f, setF] = useState({ address: customer.address ?? '', phone: customer.phone ?? '' });
	const show = useSnack((s) => s.show);
	const changed = f.address !== (customer.address ?? '') || f.phone !== (customer.phone ?? '');
	const save = () => { try { setCustomerContact(customer.id, f.address, f.phone); show('Saved'); } catch (e) { notify((e as Error).message); } };
	return (
		<Card className="gap-2">
			<Txt variant="heading">Contact (optional)</Txt>
			<Field label="Address" value={f.address} onChangeText={(address) => setF({ ...f, address })} placeholder="Street, barangay, landmark" multiline />
			<Field label="Phone" value={f.phone} onChangeText={(phone) => setF({ ...f, phone })} keyboardType="phone-pad" placeholder="0917 123 4567" />
			{changed ? <Button variant="secondary" label="Save contact" onPress={save} /> : null}
			{!changed && customer.phone ? <Button variant="tertiary" icon={Phone} label={`Call ${customer.phone}`} onPress={() => Linking.openURL(`tel:${customer.phone}`)} /> : null}
		</Card>
	);
}
