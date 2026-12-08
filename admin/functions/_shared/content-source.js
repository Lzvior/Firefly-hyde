import { commitAndPush, deleteRepoFile } from "./git.js";
import { CnbError, getRaw } from "./cnb.js";

const CONFIG_KEY = "content_storage_config";
const DEFAULT_CONFIG = { source: "cnb", publishMode: "rebuild", version: 1, updatedAt: null };
const CONTENT_PATHS = {
	announcements_all: "src/data/managed/announcements.json",
	quotes_all: "src/data/managed/quotes.json",
	devices_all: "src/data/devices.json",
	friends_all: "src/data/managed/friends.json",
	friend_applications_all: "src/data/managed/friend-applications.json",
	moments_idx: "src/data/managed/moments/index.json",
};

export function getKVNamespace(env) {
	if (env?.FIREFLY_KV) return env.FIREFLY_KV;
	// biome-ignore lint/correctness/noUndeclaredVariables: EdgeOne exposes this KV binding globally
	if (typeof firefly_kv !== "undefined" && firefly_kv) return firefly_kv;
	return null;
}

function isContentDataKey(key) {
	return Object.hasOwn(CONTENT_PATHS, key) || /^moments_\d{6}$/.test(key);
}
function sourcePath(key) {
	if (Object.hasOwn(CONTENT_PATHS, key)) return CONTENT_PATHS[key];
	const month = /^moments_(\d{6})$/.exec(key)?.[1];
	return month ? `src/data/managed/moments/${month}.json` : null;
}

export async function getContentStorageConfig(env) {
	const value = await getKVNamespace(env)?.get(CONFIG_KEY, { type: "json" });
	return normalizeContentStorageConfig(value);
}

export function normalizeContentStorageConfig(value) {
	const config = { ...DEFAULT_CONFIG, ...(value && typeof value === "object" ? value : {}) };
	return { ...config, publishMode: config.source === "server" ? "realtime" : "rebuild" };
}

export async function getServerContentStore(env) {
	const config = await getContentStorageConfig(env);
	if (config.source !== "server") return null;
	if (!env?.FIREFLY_CONTENT_STORE) {
		throw Object.assign(new Error("服务器内容存储不可用，请确认当前部署使用独立服务器并配置 FIREFLY_CONTENT_DIR"), { status: 503 });
	}
	return env.FIREFLY_CONTENT_STORE;
}

export async function getRemoteContentEnv(env) {
	const config = await getContentStorageConfig(env);
	if (config.source === "server") return env;
	if (config.source === "cnb") return { ...env, GIT_REMOTE_URL: "" };
	const remote = String(env?.GITHUB_REMOTE_URL || env?.GIT_REMOTE_URL || "").trim();
	const repo = String(env?.GITHUB_REPO || "").trim();
	const githubRemote = remote.toLowerCase().includes("github.com") ? remote : repo ? `https://github.com/${repo.replace(/\.git$/i, "")}.git` : "";
	if (!githubRemote) throw Object.assign(new Error("GitHub 内容源缺少 GITHUB_REPO 或 GitHub 格式的 GIT_REMOTE_URL"), { status: 503 });
	return { ...env, GIT_REMOTE_URL: githubRemote, CNB_TOKEN: env?.GITHUB_TOKEN || env?.CNB_TOKEN };
}

export async function readSourceRaw(env, path, readRemote) {
	const store = await getServerContentStore(env);
	if (store) return store.raw(path);
	return readRemote(await getRemoteContentEnv(env));
}

export async function listSourceMarkdown(env, path, listRemote) {
	const store = await getServerContentStore(env);
	if (store) return store.markdown(path);
	return listRemote(await getRemoteContentEnv(env));
}

export async function commitSource(env, message, mutate, commitRemote, options = {}) {
	const store = await getServerContentStore(env);
	if (!store) return commitRemote(await getRemoteContentEnv(env));
	const result = await store.transact(message, mutate, options);
	const config = await getContentStorageConfig(env);
	let publishStatus = "realtime-api";
	let publishError = null;
	if (message.startsWith("[skip build]")) publishStatus = "draft-saved";
	else if (config.publishMode === "rebuild") {
		const hook = String(env?.FIREFLY_BUILD_HOOK_URL || "").trim();
		publishStatus = hook ? "queued" : "manual-deploy-required";
		if (hook) {
			const headers = { "content-type": "application/json" };
			if (env?.FIREFLY_BUILD_HOOK_TOKEN) headers.Authorization = `Bearer ${env.FIREFLY_BUILD_HOOK_TOKEN}`;
			const response = await fetch(hook, {
				method: "POST",
				headers,
				body: JSON.stringify({ message, head: result.head, changed: result.changed }),
				signal: AbortSignal.timeout(10_000),
			});
			if (!response.ok) {
				publishStatus = "hook-failed";
				publishError = Object.assign(new Error(`服务器内容已保存，但构建钩子失败（HTTP ${response.status}）`), { status: 502, saved: true });
			}
		}
	}
	const buildRecord = { sn: result.head, status: publishStatus, commitTitle: message, createTime: new Date().toISOString(), duration: 0, sha: result.head, targetRef: "server", buildLogUrl: "", userName: "Firefly Admin" };
		await store.transact("record server content publish status", async (repo) => {
			let history = [];
			try { history = JSON.parse(await repo.read(".server-builds.json") || "[]"); } catch {}
			repo.write(".server-builds.json", JSON.stringify([buildRecord, ...(Array.isArray(history) ? history : [])].slice(0, 100)));
		}, { noHeadUpdate: true });
	if (publishError) throw publishError;
	return { commitOid: result.head, branch: "server", changed: result.changed, publishMode: config.publishMode, publishStatus };
}

export async function readServerBuilds(env) {
	const store = await getServerContentStore(env);
	if (!store) return null;
	try {
		const value = JSON.parse(await store.raw(".server-builds.json"));
		return Array.isArray(value) ? value : [];
	} catch (error) {
		if (error?.status === 404) return [];
		throw error;
	}
}

export async function deleteSourcePath(env, message, path, deleteRemote) {
	return commitSource(env, message, async (repo) => repo.delete(path), deleteRemote);
}

export async function readContentValue(env, key, namespace = getKVNamespace(env)) {
	if (!isContentDataKey(key)) return namespace?.get(key, { type: "json" }) ?? null;
	const store = await getServerContentStore(env);
	if (store) {
		try { return JSON.parse(await store.raw(`kv/${key}.json`)); }
		catch (error) { if (error?.status === 404) return null; throw error; }
	}
	const remoteEnv = await getRemoteContentEnv(env);
	try { return JSON.parse(await getRaw(remoteEnv, sourcePath(key))); }
	catch (error) {
		if (error instanceof CnbError && error.status === 404) return namespace?.get(key, { type: "json" }) ?? null;
		throw error;
	}
}

export async function writeContentValues(env, values, namespace = getKVNamespace(env)) {
	const entries = Object.entries(values);
	for (const [key] of entries) if (!isContentDataKey(key)) throw Object.assign(new Error(`Unsupported content key: ${key}`), { status: 400 });
	const store = await getServerContentStore(env);
	if (store) {
		const message = `服务器内容数据: 更新 ${entries.map(([key]) => key).join(", ")}`;
		return commitSource(env, message, async (repo) => {
			for (const [key, value] of entries) repo.write(`kv/${key}.json`, JSON.stringify(value));
		}, () => Promise.resolve());
	}
	const remoteEnv = await getRemoteContentEnv(env);
	const message = `内容数据: 更新 ${entries.map(([key]) => key).join(", ")}`;
	return commitAndPush(remoteEnv, message, async (repo) => {
		for (const [key, value] of entries) repo.write(sourcePath(key), JSON.stringify(value, null, 2) + "\n");
	});
}

export function createContentKV(env, namespace = getKVNamespace(env)) {
	return {
		async get(key, options) {
			if (isContentDataKey(key)) return readContentValue(env, key, namespace);
			return namespace?.get(key, options) ?? null;
		},
		async put(key, value, options) {
			if (!isContentDataKey(key)) {
				if (!namespace) throw Object.assign(new Error("KV 存储不可用"), { status: 503 });
				return namespace.put(key, value, options);
			}
			let normalized = value;
			if (typeof value === "string") {
				try { normalized = JSON.parse(value); } catch { normalized = value; }
			}
			return writeContentValues(env, { [key]: normalized }, namespace);
		},
		async delete(key) {
			if (!isContentDataKey(key)) return namespace?.delete(key);
			const store = await getServerContentStore(env);
			if (store) return store.transact("delete server content data", async (repo) => repo.delete(`kv/${key}.json`));
			const remoteEnv = await getRemoteContentEnv(env);
			return commitAndPush(remoteEnv, `内容数据: 删除 ${key}`, async (repo) => deleteRepoFile(repo, sourcePath(key)));
		},
		list: (...args) => namespace?.list(...args) ?? { keys: [], list_complete: true },
	};
}
