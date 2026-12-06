import { requireAuth } from "../../_shared/requireAuth.js";

const KEY = "content_backup_snapshot";
function json(data, status = 200, headers = {}) { return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } }); }
function kv(context) { return context.env?.FIREFLY_KV; }

export async function onRequestGet(context) {
	const auth = await requireAuth(context);
	if (auth instanceof Response) return auth;
	const snapshot = await kv(context)?.get(KEY, { type: "json" });
	const payload = { format: "firefly-content-backup", version: 1, exportedAt: new Date().toISOString(), data: snapshot?.data ?? {} };
	return json(payload, 200, { "content-disposition": `attachment; filename=firefly-content-${new Date().toISOString().slice(0, 10)}.json` });
}

export async function onRequestPost(context) {
	const auth = await requireAuth(context);
	if (auth instanceof Response) return auth;
	let body;
	try { body = await context.request.json(); } catch { return json({ error: "备份文件不是有效 JSON" }, 400); }
	if (body?.format !== "firefly-content-backup" || body?.version !== 1 || !body.data || typeof body.data !== "object" || Array.isArray(body.data)) return json({ error: "不支持的备份格式" }, 400);
	const stored = { data: body.data, importedAt: new Date().toISOString() };
	await kv(context).put(KEY, stored);
	return json({ ok: true, importedAt: stored.importedAt, keys: Object.keys(body.data) });
}
