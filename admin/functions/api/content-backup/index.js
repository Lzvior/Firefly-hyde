import { createContentKV, getRemoteContentEnv, getServerContentStore, getContentStorageConfig, commitSource, writeContentValues } from "../../_shared/content-source.js";
import { commitAndPush } from "../../_shared/git.js";
import { getRaw, listMarkdownFiles } from "../../_shared/cnb.js";
import { requireAuth } from "../../_shared/requireAuth.js";

const FORMAT = "firefly-content-backup";
const VERSION = 2;
const MAX_FILES = 5000;
const MAX_BYTES = 50 * 1024 * 1024;
const DATA_FILES = ["projects", "devices", "skills", "timeline"];
const SETTINGS_FILES = ["site", "sidebar", "wallpaper", "music", "pio", "effects", "announcement", "comment", "cover", "profile", "sponsor", "license", "footer", "friends-page", "relationship", "expressive-code", "mermaid", "plantuml", "dynamic", "gallery", "font"];
const KV_KEY_ALLOWLIST = new Set([
	"announcements_all", "quotes_all", "devices_all", "moments_idx", "friends_all",
	"friend_applications_all", "site_flags",
]);
const CONTENT_FILE_BY_KEY = {
	announcements_all: "src/data/managed/announcements.json",
	quotes_all: "src/data/managed/quotes.json",
	devices_all: "src/data/devices.json",
	friends_all: "src/data/managed/friends.json",
	friend_applications_all: "src/data/managed/friend-applications.json",
	moments_idx: "src/data/managed/moments/index.json",
};

function json(data, status = 200, headers = {}) {
	return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
}
function getKV(context) {
	if (context.env?.FIREFLY_KV) return context.env.FIREFLY_KV;
	// biome-ignore lint/correctness/noUndeclaredVariables: EdgeOne exposes this KV binding globally
	if (typeof firefly_kv !== "undefined" && firefly_kv) return firefly_kv;
	return null;
}
function isAllowedPath(path) {
	if (typeof path !== "string" || path.includes("\\") || path.startsWith("/") || path.split("/").some((part) => !part || part === "." || part === "..")) return false;
	return /^src\/content\/(posts|dynamic|moments|spec|places|projects)\/.+\.mdx?$/i.test(path)
		|| /^kv\/(announcements_all|quotes_all|devices_all|moments_idx|friends_all|friend_applications_all|site_flags|moments_\d{6})\.json$/.test(path)
		|| path === "src/config/FooterConfig.html"
		|| /^src\/config\/settings\/(site|sidebar|wallpaper|music|pio|effects|announcement|comment|cover|profile|sponsor|license|footer|friends-page|relationship|expressive-code|mermaid|plantuml|dynamic|gallery|font)\.json$/.test(path)
		|| /^src\/data\/managed\/(announcements|quotes|friends|friend-applications)\.json$/.test(path)
		|| /^src\/data\/managed\/moments\/(index|\d{6})\.json$/.test(path)
		|| new RegExp(`^src/data/(${DATA_FILES.join("|")})\\.json$`).test(path);
}
function isContentKey(name) {
	return KV_KEY_ALLOWLIST.has(name) || /^moments_\d{6}$/.test(name);
}
function contentFilePath(key, serverStore) {
	if (serverStore) return `kv/${key}.json`;
	if (CONTENT_FILE_BY_KEY[key]) return CONTENT_FILE_BY_KEY[key];
	const month = /^moments_(\d{6})$/.exec(key)?.[1];
	return month ? `src/data/managed/moments/${month}.json` : null;
}
function encodeFile(path, text) {
	return { path, base64: Buffer.from(text, "utf8").toString("base64") };
}
async function exportRepoFiles(env) {
	const remoteEnv = await getRemoteContentEnv(env);
	const paths = new Set();
	for (const directory of ["src/content/posts", "src/content/dynamic", "src/content/moments", "src/content/spec", "src/content/places", "src/content/projects"]) {
		try { for (const path of await listMarkdownFiles(remoteEnv, directory)) if (isAllowedPath(path)) paths.add(path); } catch (error) { if (error?.status !== 404) throw error; }
	}
	for (const domain of SETTINGS_FILES) paths.add(`src/config/settings/${domain}.json`);
	for (const name of DATA_FILES) paths.add(`src/data/${name}.json`);
	for (const path of Object.values(CONTENT_FILE_BY_KEY)) paths.add(path);
	try {
		const index = JSON.parse(await getRaw(remoteEnv, CONTENT_FILE_BY_KEY.moments_idx));
		for (const month of index?.months || []) if (/^\d{6}$/.test(month)) paths.add(contentFilePath(`moments_${month}`, false));
	} catch (error) { if (error?.status !== 404) throw error; }
	paths.add("src/config/FooterConfig.html");
	const files = [];
	for (const path of [...paths].sort()) {
		try { files.push(encodeFile(path, await getRaw(remoteEnv, path))); } catch (error) { if (error?.status !== 404) throw error; }
	}
	return files;
}

export async function onRequestGet(context) {
	const auth = await requireAuth(context);
	if (auth instanceof Response) return auth;
	try {
		const config = await getContentStorageConfig(context.env);
		const store = await getServerContentStore(context.env);
		const files = store ? await store.exportAll() : await exportRepoFiles(context.env);
		const namespace = getKV(context);
		const kvValues = {};
		const candidateKeys = new Set([...KV_KEY_ALLOWLIST]);
		if (namespace?.list) {
			let cursor;
			do {
				const page = await namespace.list({ limit: 1000, ...(cursor ? { cursor } : {}) });
				for (const key of page.keys || []) if (isContentKey(key.name)) candidateKeys.add(key.name);
				cursor = page.list_complete ? null : page.cursor;
			} while (cursor);
		}
		const contentKv = createContentKV(context.env, namespace);
		const index = await contentKv.get("moments_idx", { type: "json" });
		for (const month of index?.months || []) if (/^\d{6}$/.test(month)) candidateKeys.add(`moments_${month}`);
		for (const key of candidateKeys) {
			const value = await contentKv.get(key, { type: "json" });
			if (value !== null && value !== undefined) kvValues[key] = value;
		}
		const payload = { format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), source: config.source, files, kv: kvValues };
		return json(payload, 200, { "content-disposition": `attachment; filename=firefly-content-${new Date().toISOString().slice(0, 10)}.json` });
	} catch (error) {
		return json({ error: error?.message || "导出内容失败" }, error?.status || 500);
	}
}

export async function onRequestPost(context) {
	const auth = await requireAuth(context);
	if (auth instanceof Response) return auth;
	let body;
	try { body = await context.request.json(); } catch { return json({ error: "备份文件不是有效 JSON" }, 400); }
	if (body?.format !== FORMAT || body?.version !== VERSION) return json({ error: "备份版本不受支持，请从原站重新导出 v2 完整备份" }, 400);
	const files = body.files;
	const values = body.kv;
	if (!Array.isArray(files) || !values || typeof values !== "object" || Array.isArray(values)) return json({ error: "备份内容结构无效" }, 400);
	if (!["server", "github", "cnb"].includes(body.source)) return json({ error: "备份缺少有效的数据来源信息" }, 400);
	if (files.length > MAX_FILES || Object.keys(values).some((key) => !isContentKey(key))) return json({ error: "备份文件数量或 KV 键不符合限制" }, 400);
	let bytes = 0;
	const normalized = [];
	const seen = new Set();
	for (const file of files) {
		if (!file || !isAllowedPath(file.path) || typeof file.base64 !== "string" || seen.has(file.path)) return json({ error: `备份文件路径无效：${file?.path || "未知"}` }, 400);
		seen.add(file.path);
		bytes += Buffer.byteLength(file.base64, "base64");
		if (bytes > MAX_BYTES) return json({ error: "备份文件超过 50 MB 限制" }, 413);
		normalized.push({ path: file.path, base64: file.base64 });
	}
	const namespace = getKV(context);
	const hasKvOnlySettings = Object.hasOwn(values, "site_flags");
	if (hasKvOnlySettings && !namespace) return json({ error: "KV 存储不可用，未导入任何内容" }, 503);
	try {
		const store = await getServerContentStore(context.env);
		const incomingFiles = normalized.map((file) => {
			if (store || !file.path.startsWith("kv/")) return file;
			const key = file.path.slice(3).replace(/\.json$/, "");
			const path = contentFilePath(key, false);
			return path ? { ...file, path } : file;
		});
		if (new Set(incomingFiles.map((file) => file.path)).size !== incomingFiles.length) return json({ error: "备份文件映射后出现重复路径" }, 400);
		const incoming = new Set(incomingFiles.map((file) => file.path));
		if (store) {
			await store.importAll(incomingFiles);
		} else {
			const remoteEnv = await getRemoteContentEnv(context.env);
			const allowedExisting = await exportRepoFiles(remoteEnv);
			const message = "管理后台：导入完整内容备份";
			const applyImport = async (repo) => {
				for (const file of allowedExisting) if (!incoming.has(file.path)) repo.delete(file.path);
				for (const file of incomingFiles) repo.write(file.path, Buffer.from(file.base64, "base64"));
			};
			await commitSource(context.env, message, applyImport, (sourceEnv) => commitAndPush(sourceEnv, message, applyImport));
		}
		const importedKeys = [];
		const filePaths = new Set(incomingFiles.map((file) => file.path));
		const contentValues = {};
		for (const [key, value] of Object.entries(values)) {
			const keyPath = contentFilePath(key, Boolean(store));
			if (keyPath && filePaths.has(keyPath)) { importedKeys.push(key); continue; }
			if (key === "site_flags") {
				await namespace.put(key, JSON.stringify(value));
			} else contentValues[key] = value;
			importedKeys.push(key);
		}
		if (Object.keys(contentValues).length) await writeContentValues(context.env, contentValues, namespace);
		return json({ ok: true, importedFiles: normalized.length, importedKeys, source: (await getContentStorageConfig(context.env)).source });
	} catch (error) {
		return json({ error: error?.message || "导入失败", partial: true }, error?.status || 500);
	}
}
