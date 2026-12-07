/** Money is integer centavos everywhere. */
export function peso(centavos: number): string {
	const whole = centavos % 100 === 0;
	return '₱' + (centavos / 100).toLocaleString('en-PH', {
		minimumFractionDigits: whole ? 0 : 2,
		maximumFractionDigits: 2,
	});
}

/** "Tue, Dec 8" for an ISO date (YYYY-MM-DD), in Manila time. */
export function shortDate(isoDate: string): string {
	const d = new Date(isoDate + 'T12:00:00+08:00');
	return d.toLocaleDateString('en-US', {
		weekday: 'short', month: 'short', day: 'numeric', timeZone: 'Asia/Manila',
	});
}

export function weekday(isoDate: string): string {
	const d = new Date(isoDate + 'T12:00:00+08:00');
	return d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Manila' });
}

