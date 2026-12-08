import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

test("frontend and backend artifacts install into the existing release layout independently", async (t) => {
	const root = await mkdtemp(join(tmpdir(), "firefly-split-"));
	t.after(() => rm(root, { recursive: true, force: true }));
	const files = {
		"dist/index.html": "blog",
		"dist/admin/index.html": "stale admin",
		"dist/api/allPostMeta.json": "[]",
		"admin/dist/index.html": "admin",
		"admin/server.mjs": "// server",
		"admin/content-store.mjs": "// store",
		"admin/functions/api/posts/index.js": "// route",
		"admin/functions/api/posts/index.test.mjs": "// test",
		"admin/functions/_shared/vendor/isomorphic-git.bundle.js": "// git",
		"admin/.env.local": "excluded",
		"src/config/settings/site.json": "{}",
		"src/config/FooterConfig.html": "footer",
		"src/content/spec/about.md": "about",
		"src/data/devices.ts": "// devices",
	};
	for (const [path, text] of Object.entries(files)) {
		const target = join(root, path);
		await mkdir(dirname(target), { recursive: true });
		await writeFile(target, text);
	}
	const { stageFrontend, stageBackend, mergeServerRelease } = await import("./stage-release.mjs");
	await stageFrontend(root);
	assert.equal(await readFile(join(root, "release/frontend/index.html"), "utf8"), "blog");
	assert.equal(await readFile(join(root, "release/frontend/api/allPostMeta.json"), "utf8"), "[]");
	await assert.rejects(readFile(join(root, "release/frontend/admin/index.html")), { code: "ENOENT" });
	await rm(join(root, "dist"), { recursive: true });
	await stageBackend(root);
	assert.equal(await readFile(join(root, "release/backend/dist/admin/index.html"), "utf8"), "admin");
	assert.equal(await readFile(join(root, "release/backend/admin/seed/src/config/settings/site.json"), "utf8"), "{}");
	await assert.rejects(readFile(join(root, "release/backend/admin/.env.local")), { code: "ENOENT" });
	await assert.rejects(readFile(join(root, "release/backend/admin/functions/api/posts/index.test.mjs")), { code: "ENOENT" });
	await mergeServerRelease(root, "a".repeat(40));
	assert.equal(await readFile(join(root, "release/server/dist/index.html"), "utf8"), "blog");
	assert.equal(await readFile(join(root, "release/server/dist/admin/index.html"), "utf8"), "admin");
	assert.equal(await readFile(join(root, "release/server/dist/release-version.txt"), "utf8"), `${"a".repeat(40)}\n`);
});
