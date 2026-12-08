export function isHourComplete(hour: string): boolean {
	return /^[2-9]$/.test(hour) || /^1[0-2]$/.test(hour);
}

export function guessPeriod(hour: string): 'am' | 'pm' | null {
	if (!/^\d{1,2}$/.test(hour.trim())) {
		return null;
	}
	const value = Number(hour);
	if (value >= 7 && value <= 11) {
		return 'am';
	}
	if (12 === value || (value >= 1 && value <= 6)) {
		return 'pm';
	}
	return null;
}
