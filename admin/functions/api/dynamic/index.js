import { extractExcerpt, parsePost } from "../../_shared/frontmatter.js";
import { commitSource, deleteSourcePath, listSourceMarkdown, readSourceRaw } from "../../_shared/content-source.js";
import { CnbError, getRaw, listMarkdownFiles } from "../../_shared/cnb.js";
import { commitAndPush, GitOpError } from "../../_shared/git.js";
import { requireAuth } from "../../_shared/requireAuth.js";

const DIR = "src/content/dynamic";
const IMAGE = /!\[([^\]]*)\]\((\S+?)(?:\s+["']([^"']*)["'])?\)/g;

function json(data, status = 200) {
	return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
function escapeHtml(value) {
	return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
function renderSafeMarkdown(text) {
	return String(text).split(/\n{2,}/).map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`).join("");
}
function normalizePath(value) {
	const path = String(value || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
	if (!path || path.split("/").some((part) => !part || part === "." || part === "..") || !/\.md$/i.test(path)) return null;
	return path;
}
function serialize(frontmatter, body) {
	const published = new Date(frontmatter.published || Date.now());
	if (Number.isNaN(published.getTime())) throw Object.assign(new Error("published 日期无效"), { status: 400 });
	const location = JSON.stringify(String(frontmatter.location || ""));
	const lines = ["---", `published: ${published.toISOString()}`, `pinned: ${frontmatter.pinned === true}`, `location: ${location}`, "---", "", String(body || "")];
	return `${lines.join("\n").replace(/\n+$/, "")}\n`;
}
async function listPaths(env) {
	return listSourceMarkdown(env, DIR, (remoteEnv) => listMarkdownFiles(remoteEnv, DIR));
}
async function rawAt(env, path) {
	return readSourceRaw(env, path, (remoteEnv) => getRaw(remoteEnv, path));
}

export async function onRequestGet(context) {
	const requestedPath = new URL(context.request.url).searchParams.get("path");
	if (requestedPath) {
		const auth = await requireAuth(context);
		if (auth instanceof Response) return auth;
		const rel = normalizePath(requestedPath);
		if (!rel) return json({ error: "path 必须是安全的 .md 相对路径" }, 400);
		try {
			const raw = await rawAt(context.env, `${DIR}/${rel}`);
			const { frontmatter, body } = parsePost(raw);
			return json({ path: rel, frontmatter, body });
		} catch (error) {
			return json({ error: error?.message || "读取动态失败" }, error?.status || 500);
		}
	}
	try {
		const paths = await listPaths(context.env);
		const entries = await Promise.all(paths.map(async (path) => {
			const raw = await rawAt(context.env, path);
			const { frontmatter, body } = parsePost(raw);
			const images = [];
			const content = body.replace(IMAGE, (_match, alt, src, title) => {
				images.push({ alt: String(alt || ""), src: String(src || ""), ...(title ? { title: String(title) } : {}) });
				return "";
			});
			const published = new Date(frontmatter.published || 0).getTime();
			if (!Number.isFinite(published) || published <= 0) return null;
			const id = path.slice(DIR.length + 1).replace(/\.md$/i, "");
			return { id, published, html: renderSafeMarkdown(content), images, searchText: extractExcerpt(body, 1000).toLocaleLowerCase(), pinned: frontmatter.pinned === true, location: String(frontmatter.location || "") };
		}));
	return json(entries.filter(Boolean).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.published - a.published));
	} catch (error) {
		return json({ error: error?.message || "读取动态失败" }, error?.status || 500);
	}
}

export async function onRequestPost(context) {
	const auth = await requireAuth(context);
	if (auth instanceof Response) return auth;
	let body;
	try { body = await context.request.json(); } catch { return json({ error: "请求体不是有效 JSON" }, 400); }
	const rel = normalizePath(body?.path);
	if (!rel) return json({ error: "path 必须是安全的 .md 相对路径" }, 400);
	let content;
	try { content = serialize(body.frontmatter || {}, body.body); } catch (error) { return json({ error: error.message }, error.status || 400); }
	const path = `${DIR}/${rel}`;
	const message = `动态: 更新 ${rel}`;
	try {
		const result = await commitSource(context.env, message, async (repo) => repo.write(path, content), (remoteEnv) => commitAndPush(remoteEnv, message, async (repo) => repo.write(path, content)));
		return json({ ok: true, path: rel, commit: result.commitOid, branch: result.branch, publishMode: result.publishMode, publishStatus: result.publishStatus }, 201);
	} catch (error) {
		return json({ error: error?.message || "保存动态失败", saved: error?.saved === true }, error?.status || (error instanceof GitOpError ? error.status : 500));
	}
}

export async function onRequestPut(context) {
	const auth = await requireAuth(context);
	if (auth instanceof Response) return auth;
	let body;
	try { body = await context.request.json(); } catch { return json({ error: "请求体不是有效 JSON" }, 400); }
	const rel = normalizePath(body?.path);
	if (!rel) return json({ error: "path 必须是安全的 .md 相对路径" }, 400);
	let content;
	try { content = serialize(body.frontmatter || {}, body.body); } catch (error) { return json({ error: error.message }, error.status || 400); }
	const path = `${DIR}/${rel}`;
	const message = `动态: 更新 ${rel}`;
	try {
		const result = await commitSource(context.env, message, async (repo) => repo.write(path, content), (remoteEnv) => commitAndPush(remoteEnv, message, async (repo) => repo.write(path, content)));
		return json({ ok: true, path: rel, commit: result.commitOid, branch: result.branch, publishMode: result.publishMode, publishStatus: result.publishStatus });
	} catch (error) {
		return json({ error: error?.message || "更新动态失败", saved: error?.saved === true }, error?.status || (error instanceof GitOpError ? error.status : 500));
	}
}

export async function onRequestDelete(context) {
	const auth = await requireAuth(context);
	if (auth instanceof Response) return auth;
	const rel = normalizePath(new URL(context.request.url).searchParams.get("path"));
	if (!rel) return json({ error: "path 必须是安全的 .md 相对路径" }, 400);
	const path = `${DIR}/${rel}`;
	try {
		const result = await deleteSourcePath(context.env, `动态: 删除 ${rel}`, path, (remoteEnv) => commitAndPush(remoteEnv, `动态: 删除 ${rel}`, async (repo) => repo.delete(path)));
		return json({ ok: true, path: rel, commit: result.commitOid, branch: result.branch, publishMode: result.publishMode, publishStatus: result.publishStatus });
	} catch (error) {
		return json({ error: error?.message || "删除动态失败" }, error?.status || 500);
	}
}
