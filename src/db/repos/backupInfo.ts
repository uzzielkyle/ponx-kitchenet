import { getSetting } from './settings';
import { daysBetween, todayManila } from '../../domain/dates.ts';

/** Backup reminder after 7 days (instructions §5.10). */
export function backupDue(): boolean {
	const last = getSetting('last_backup_at');
	return !last || daysBetween(last, todayManila()) >= 7;
}
