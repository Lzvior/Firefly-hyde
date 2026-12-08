import assert from "node:assert/strict";
import test from "node:test";
import { getContentStorageConfig } from "./content-source.js";

test("publish mode is derived from the selected content storage", async () => {
	for (const source of ["github", "cnb"]) {
		const config = await getContentStorageConfig({
			FIREFLY_KV: { get: async () => ({ source, publishMode: "realtime" }) },
		});
		assert.equal(config.publishMode, "rebuild", `${source} must rebuild after pushing`);
	}

	const server = await getContentStorageConfig({
		FIREFLY_KV: { get: async () => ({ source: "server", publishMode: "rebuild" }) },
	});
	assert.equal(server.publishMode, "realtime");
});
