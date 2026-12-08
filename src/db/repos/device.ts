import { v7 } from 'uuid';
import { db } from '../client';
import { setSetting } from './settings';
import { seedCategories } from './glossary';
import { ensurePayMethods } from './payments';
import { hashPin } from '../../domain/pin.ts';

export interface MainSetup { business: string; pageName: string; contact: string; pin: string }

/** First-run setup for the Main phone: identity, business info, PIN, seed categories. */
export function setupMain(s: MainSetup): void {
	db.transaction((tx) => {
		const id = v7();
		setSetting('device_id', id, tx);
		setSetting('main_id', id, tx);
		setSetting('device_label', 'Main', tx);
		setSetting('device_prefix', 'M', tx);
		setSetting('business_name', s.business.trim() || "Ponx's KitcheNet", tx);
		setSetting('page_name', s.pageName.trim(), tx);
		setSetting('contact_no', s.contact.trim(), tx);
		setSetting('default_aspect', '1:1', tx);
		setSetting('pin_hash', hashPin(s.pin), tx);
		setSetting('role', 'main', tx);
	});
	seedCategories();
	ensurePayMethods();
}
