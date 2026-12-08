export function readPostedJson(formData: FormData, field: string): unknown {
	try {
		return JSON.parse(String(formData.get(field)));
	} catch {
		return null;
	}
}
