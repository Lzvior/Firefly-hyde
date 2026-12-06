import { readSourceRaw } from "../../../_shared/content-source.js";
import { CnbError, getRaw } from "../../../_shared/cnb.js";

const ALLOWED = new Set(["projects", "skills", "timeline"]);
function json(data, status = 200) {
	return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60, s-maxage=60" } });
}
export async function onRequestGet(context) {
	const name = context.params?.name;
	if (typeof name !== "string" || !ALLOWED.has(name)) return json({ error: "unsupported_data" }, 400);
	const path = `src/data/${name}.json`;
	try {
		const raw = await readSourceRaw(context.env, path, (remoteEnv) => getRaw(remoteEnv, path));
		return json({ name, data: JSON.parse(raw) });
	} catch (error) {
		const status = error instanceof CnbError ? error.status : error?.status || 500;
		return json({ error: error?.message || "读取资料失败" }, status);
	}
}
export async function onRequest(context) {
	if (context.request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
	return onRequestGet(context);
}
