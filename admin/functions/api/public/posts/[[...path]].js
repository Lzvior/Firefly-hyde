import { readPublicPost } from "../../../_shared/public-posts.js";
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
		const post = await readPublicPost(context.env, context.params?.path);
		return post
			? jsonResponse({ post }, { cache: "no-store", headers: cors })
			: errorResponse(404, "文章不存在");
	} catch (error) {
		return errorResponse(error?.status || 500, error?.status ? error.message : "读取公开文章失败");
	}
}
