import { requireAuth } from "../../_shared/requireAuth.js";

const KEY = "content_storage_config";
const DEFAULTS = { source: "server", publishMode: "rebuild", version: 1, updatedAt: null };

function json(data, status = 200) {
	return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
function kv(context) { return context.env?.FIREFLY_KV; }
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
	const publishMode = body?.publishMode ?? current.publishMode;
	if (!['github', 'server'].includes(source)) return json({ error: "source 必须是 github 或 server" }, 400);
	if (!['realtime', 'rebuild'].includes(publishMode)) return json({ error: "publishMode 必须是 realtime 或 rebuild" }, 400);
	const config = { ...current, source, publishMode, version: current.version + 1, updatedAt: new Date().toISOString() };
	await kv(context).put(KEY, config);
	return json({ ok: true, config });
}
