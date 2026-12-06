import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("server content works without Git credentials and rejects traversal", async () => {
	const { createContentStore } = await import("./content-store.mjs");
	const root = await mkdtemp(join(tmpdir(), "firefly-content-"));
	const outsideDir = `${root}-outside`;
	try {
		const store = createContentStore(root);
		await store.transact("create article", async (repo) => repo.write("src/content/posts/example.md", "---\ntitle: Example\n---\nBody"));
		assert.match(await store.raw("src/content/posts/example.md"), /Body/);
		assert.deepEqual(await store.markdown("src/content/posts"), ["src/content/posts/example.md"]);
		assert.equal((await store.contents("src/content/posts"))[0].name, "example.md");
		await assert.rejects(store.raw("../../etc/passwd"), /path/i);
		await mkdir(outsideDir, { recursive: true });
		await writeFile(join(outsideDir, "escape.md"), "outside");
		await symlink(outsideDir, join(root, "src/content/posts/escape"), "junction");
		await assert.rejects(store.raw("src/content/posts/escape/escape.md"), /path/i);
		const snapshot = await store.exportAll();
		await store.transact("add temporary file", async (repo) => repo.write("src/content/posts/temporary.md", "temporary"));
		await store.importAll(snapshot);
		await assert.rejects(store.raw("src/content/posts/temporary.md"), { status: 404 });
		assert.match(await store.raw("src/content/posts/example.md"), /Body/);
		const version = await store.head();
		await assert.rejects(store.transact("stale", async () => {}, { expectHead: "old" }), /changed/i);
		assert.equal(await store.head(), version);
	} finally {
		await rm(root, { recursive: true, force: true });
		await rm(outsideDir, { recursive: true, force: true });
	}
});
