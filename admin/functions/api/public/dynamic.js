import { onRequestGet } from "../dynamic/index.js";

export async function onRequest(context) {
	if (context.request.method === "OPTIONS") {
		return new Response(null, { status: 204, headers: { "access-control-allow-origin": context.env?.PUBLIC_ALLOWED_ORIGIN || "*", "access-control-allow-methods": "GET, OPTIONS", "cache-control": "no-store" } });
	}
	if (context.request.method !== "GET") {
		return new Response(JSON.stringify({ error: "method_not_allowed" }), { status: 405, headers: { "content-type": "application/json; charset=utf-8", allow: "GET, OPTIONS" } });
	}
	return onRequestGet(context);
}
