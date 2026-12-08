import { apiClient } from "./client";

export type SyncTarget = "github" | "cnb";
export type ContentSource = "github" | "cnb" | "server";
export type PublishMode = "realtime" | "rebuild";
export interface ContentStorageConfig { source: ContentSource; publishMode: PublishMode; syncTarget?: SyncTarget; version: number; updatedAt: string | null; }
export const contentStorageApi = {
	get: () => apiClient.get<{ config: ContentStorageConfig }>("/api/content-storage"),
	set: (config: Pick<ContentStorageConfig, "source" | "publishMode" | "syncTarget">) => apiClient.post<{ ok: true; config: ContentStorageConfig }>("/api/content-storage", config),
	exportUrl: "/api/content-backup",
	import: (data: unknown) => apiClient.post<{ ok: true; importedFiles: number; importedKeys: string[]; source: ContentSource }>("/api/content-backup", data),
};

