import { apiClient } from "./client";

export interface DynamicEntry {
	id: string;
	published: number;
	html: string;
	images: { alt: string; src: string; title?: string }[];
	searchText: string;
	pinned: boolean;
	location: string;
}
export interface DynamicDetail {
	path: string;
	frontmatter: { published: string; pinned?: boolean; location?: string; [key: string]: unknown };
	body: string;
}
export interface DynamicSavePayload { frontmatter: DynamicDetail["frontmatter"]; body: string; }
export const dynamicApi = {
	list: () => apiClient.get<DynamicEntry[]>("/api/dynamic"),
	get: (path: string) => apiClient.get<DynamicDetail>(`/api/dynamic?path=${encodeURIComponent(path)}`),
	create: (data: DynamicSavePayload & { path: string }) => apiClient.post<{ ok: true; path: string; publishStatus?: string }>("/api/dynamic", data),
	update: (path: string, data: DynamicSavePayload) => apiClient.put<{ ok: true; path: string; publishStatus?: string }>("/api/dynamic", { ...data, path }),
	remove: (path: string) => apiClient.delete<{ ok: true; path: string }>(`/api/dynamic?path=${encodeURIComponent(path)}`),
};
