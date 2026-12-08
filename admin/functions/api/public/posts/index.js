import { listPublicPosts } from "../../../_shared/public-posts.js";
import { errorResponse, jsonResponse, methodNotAllowed } from "../../../_shared/response.js";

function headers(context) {
	return { "Access-Control-Allow-Origin": context.env?.PUBLIC_ALLOWED_ORIGIN || "*" };
}

export async function onRequest(context) {
	const cors = headers(context);
	if (context.request.method === "OPTIONS") {
		return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "GET, OPTIONS", "Cache-Control": "no-store" } });
	}
	if (context.request.method !== "GET") return methodNotAllowed(["GET", "OPTIONS"]);
	try {
		const posts = await listPublicPosts(context.env);
		return jsonResponse({ posts, total: posts.length }, { cache: "no-store", headers: cors });
	} catch (error) {
		return errorResponse(error?.status || 500, error?.status ? error.message : "读取公开文章失败");
	}
}
