import { requireAuth } from "../../_shared/requireAuth.js";

const KEY = "content_storage_config";
const DEFAULTS = { source: "cnb", publishMode: "rebuild", version: 1, updatedAt: null };

function json(data, status = 200) {
	return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
function kv(context) {
	if (context.env?.FIREFLY_KV) return context.env.FIREFLY_KV;
	// biome-ignore lint/correctness/noUndeclaredVariables: EdgeOne exposes this KV binding globally
	if (typeof firefly_kv !== "undefined" && firefly_kv) return firefly_kv;
	return null;
}
async function readConfig(context) {
	const value = await kv(context)?.get(KEY, { type: "json" });
	return { ...DEFAULTS, ...(value && typeof value === "object" ? value : {}) };
}

export async function onRequestGet(context) {
	const auth = await requireAuth(context);
	if (auth instanceof Response) return auth;
	return json({ config: await readConfig(context) });
}

export async function onRequestPost(context) {
	const auth = await requireAuth(context);
	if (auth instanceof Response) return auth;
	let body;
	try { body = await context.request.json(); } catch { return json({ error: "请求体解析失败" }, 400); }
	const current = await readConfig(context);
	const source = body?.source ?? current.source;
    const syncTarget = body?.syncTarget ?? current.syncTarget;
	const publishMode = source === "server" ? "realtime" : (body?.publishMode ?? current.publishMode);
	if (!["github", "cnb", "server"].includes(source)) return json({ error: "source 必须是 github、cnb 或 server" }, 400);
	if (source === "server" && !context.env?.FIREFLY_CONTENT_STORE) return json({ error: "当前部署没有本地服务器内容存储；服务器模式只支持独立 Node 部署" }, 503);
    if (source === "server" && syncTarget && !["github", "cnb"].includes(syncTarget)) return json({ error: "syncTarget 必须是 github 或 cnb" }, 400);
	if (!["realtime", "rebuild"].includes(publishMode)) return json({ error: "publishMode 必须是 realtime 或 rebuild" }, 400);
	const namespace = kv(context);
	if (!namespace) return json({ error: "内容存储配置 KV 不可用" }, 503);
	const config = { ...current, source, publishMode, syncTarget, version: current.version + 1, updatedAt: new Date().toISOString() };
	await namespace.put(KEY, JSON.stringify(config));
    if (source === "server") {
        await context.env.FIREFLY_CONTENT_STORE.ensureSeeded();
    }
	return json({ ok: true, config });
}




