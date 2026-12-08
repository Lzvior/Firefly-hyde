import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { createContentStore } from "../../../../content-store.mjs";
import { onRequest as onListRequest } from "./index.js";
import { onRequest as onPostRequest } from "./[[...path]].js";

test("public posts API returns published server posts and hides drafts", async (t) => {
	const root = await mkdtemp(join(tmpdir(), "firefly-public-posts-"));
	t.after(() => rm(root, { recursive: true, force: true }));
	const files = {
		"src/content/posts/notes/live.md": "---\ntitle: Live article\npublished: 2026-12-08\ndraft: false\ncategory: Notes\n---\nVisible body",
		"src/content/posts/notes/draft.md": "---\ntitle: Hidden draft\npublished: 2026-12-08\ndraft: true\n---\nDraft body",
	};
	for (const [path, content] of Object.entries(files)) {
		const target = join(root, path);
		await mkdir(dirname(target), { recursive: true });
		await writeFile(target, content);
	}
	const env = {
		FIREFLY_KV: {
			get: async (key) => key === "content_storage_config" ? { source: "server", publishMode: "realtime" } : null,
		},
		FIREFLY_CONTENT_STORE: createContentStore(root),
	};
	const context = {
		request: new Request("https://blog.test/api/public/posts"),
		env,
		params: {},
	};
	const response = await onListRequest(context);
	assert.equal(response.status, 200);
	const result = await response.json();
	assert.equal(result.total, 1);
	assert.equal(result.posts[0].title, "Live article");
	assert.equal(result.posts[0].path, "notes/live.md");
	assert.equal(JSON.stringify(result).includes("Hidden draft"), false);

	const postResponse = await onPostRequest({
		...context,
		request: new Request("https://blog.test/api/public/posts/notes/live.md"),
		params: { path: ["notes", "live.md"] },
	});
	assert.equal(postResponse.status, 200);
	assert.equal((await postResponse.json()).post.body, "Visible body");

	const draftResponse = await onPostRequest({
		...context,
		request: new Request("https://blog.test/api/public/posts/notes/draft.md"),
		params: { path: ["notes", "draft.md"] },
	});
	assert.equal(draftResponse.status, 404);
});
