import { siteConfig } from "@/config";

export async function loadManagedData<T>(name: "skills" | "timeline", fallback: T): Promise<T> {
	const siteUrl = siteConfig.site_url;
	if (import.meta.env.DEV || !siteUrl || siteUrl.includes("your-domain.com")) return fallback;
	try {
		const endpoint = new URL(`/api/public/data/${name}`, siteUrl);
		const response = await fetch(endpoint, { signal: AbortSignal.timeout(3000) });
		if (!response.ok) return fallback;
		const payload = (await response.json()) as { data?: unknown };
		return payload.data == null ? fallback : payload.data as T;
	} catch {
		return fallback;
	}
}
