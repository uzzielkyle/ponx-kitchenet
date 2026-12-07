export async function confirm(title: string, message: string): Promise<boolean> {
	return window.confirm(`${title}\n\n${message}`);
}

export function notify(title: string, message?: string): void {
	window.alert(message ? `${title}\n\n${message}` : title);
}
