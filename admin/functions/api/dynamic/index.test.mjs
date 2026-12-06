import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createContentStore } from "../../../content-store.mjs";
import { onRequestGet } from "./index.js";

test("public dynamic feed reads selected server source and escapes markup", async () => {
	const root = await mkdtemp(join(tmpdir(), "firefly-dynamic-"));
	try {
		const store = createContentStore(root);
		const kv = {
			async get(key, options) {
				if (key === "content_storage_config" && options?.type === "json") return { source: "server", publishMode: "realtime" };
				return null;
			},
		};
		await store.transact("seed dynamic entries", async (repo) => {
			repo.write("src/content/dynamic/newer.md", "---\npublished: 2026-12-07T12:00:00.000Z\npinned: true\nlocation: Tokyo\n---\n<script>alert(1)</script>\n\n![cat](https://example.test/cat.png)");
			repo.write("src/content/dynamic/older.md", "---\npublished: 2026-12-06T12:00:00.000Z\npinned: false\nlocation: \"\"\n---\nHello");
		});
		const response = await onRequestGet({ request: new Request("https://example.test/api/dynamic"), env: { FIREFLY_KV: kv, FIREFLY_CONTENT_STORE: store } });
		assert.equal(response.status, 200);
		const entries = await response.json();
		assert.equal(entries.length, 2);
		assert.equal(entries[0].pinned, true);
		assert.match(entries[0].html, /&lt;script&gt;/);
		assert.equal(entries[0].images[0].src, "https://example.test/cat.png");
		assert.equal(entries[1].id, "older");
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
