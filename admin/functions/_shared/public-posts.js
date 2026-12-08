import { listSourceMarkdown, readSourceRaw } from "./content-source.js";
import { CnbError, getRaw, listMarkdownFiles } from "./cnb.js";
import { extractExcerpt, parsePost } from "./frontmatter.js";

const BLOG_DIR = "src/content/posts";
const CONCURRENCY = 6;

function mapLimit(items, limit, fn) {
	const results = new Array(items.length);
	let next = 0;
	async function worker() {
		while (next < items.length) {
			const index = next++;
			results[index] = await fn(items[index]);
		}
	}
	return Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker)).then(() => results);
}

function normalizedPath(value) {
	const raw = Array.isArray(value) ? value.join("/") : String(value ?? "");
	let path;
	try {
		path = raw.split("/").map(decodeURIComponent).join("/");
	} catch {
		return null;
	}
	const segments = path.split("/");
	if (
		!path ||
		path.includes("\\") ||
		segments.some((segment) => !segment || segment === "." || segment === "..") ||
		!/\.mdx?$/i.test(path)
	) return null;
	return path;
}

function metadata(path, frontmatter, body) {
	const id = path.replace(/\.mdx?$/i, "");
	return {
		id,
		path,
		title: String(frontmatter.title || id),
		published: String(frontmatter.published || ""),
		updated: String(frontmatter.updated || ""),
		category: String(frontmatter.category || ""),
		tags: Array.isArray(frontmatter.tags) ? frontmatter.tags.map(String) : [],
		description: String(frontmatter.description || ""),
		excerpt: String(frontmatter.description || extractExcerpt(body)),
		image: String(frontmatter.image || ""),
		pinned: frontmatter.pinned === true,
	};
}

function isPublic(frontmatter) {
	return frontmatter.draft !== true && !frontmatter.password;
}

export async function listPublicPosts(env) {
	const paths = await listSourceMarkdown(env, BLOG_DIR, (remoteEnv) => listMarkdownFiles(remoteEnv, BLOG_DIR));
	const items = await mapLimit(paths, CONCURRENCY, async (absolutePath) => {
		try {
			const raw = await readSourceRaw(env, absolutePath, (remoteEnv) => getRaw(remoteEnv, absolutePath));
			const { frontmatter, body } = parsePost(raw);
			if (!isPublic(frontmatter)) return null;
			const path = absolutePath.startsWith(`${BLOG_DIR}/`)
				? absolutePath.slice(BLOG_DIR.length + 1)
				: absolutePath;
			return metadata(path, frontmatter, body);
		} catch (error) {
			if (error instanceof CnbError && error.status === 404) return null;
			throw error;
		}
	});
	const posts = items.filter(Boolean);
	posts.sort((a, b) => Number(b.pinned) - Number(a.pinned) || Date.parse(b.published) - Date.parse(a.published));
	return posts;
}

export async function readPublicPost(env, value) {
	const path = normalizedPath(value);
	if (!path) return null;
	const absolutePath = `${BLOG_DIR}/${path}`;
	const raw = await readSourceRaw(env, absolutePath, (remoteEnv) => getRaw(remoteEnv, absolutePath));
	const { frontmatter, body } = parsePost(raw);
	if (!isPublic(frontmatter)) return null;
	return { ...metadata(path, frontmatter, body), body };
}
