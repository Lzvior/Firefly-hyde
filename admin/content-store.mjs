import { createHash, randomUUID } from "node:crypto";
import { copyFile, mkdir, lstat, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

const HEAD_FILE = ".firefly-content-head";

function invalidPath() {
	return Object.assign(new Error("Invalid content path"), { status: 400 });
}

export function createContentStore(root, options = {}) {
	const base = resolve(root);
	const seedRoot = options.seedRoot;
	let queue = Promise.resolve();
	let seedPromise = null;

	function ensureSeeded() {
		if (!seedRoot) return Promise.resolve();
		if (seedPromise) return seedPromise;
		const run = queue.then(async () => {
			async function copyMissing(path) {
				const src = join(seedRoot, path.slice(4));
				const dest = resolvePath(path);
				await assertNoSymlink(dest);
				const info = await lstat(src).catch((error) => {
					if (error.code === "ENOENT") return null;
					throw error;
				});
				if (info?.isDirectory()) {
					for (const name of await readdir(src)) {
						if (!name.startsWith(".")) await copyMissing(`${path}/${name}`);
					}
				} else if (info?.isFile()) {
					await mkdir(dirname(dest), { recursive: true });
					await copyFile(src, dest, constants.COPYFILE_EXCL).catch((error) => {
						if (error.code !== "EEXIST") throw error;
					});
				}
			}
			for (const path of ["src/config/settings", "src/config/FooterConfig.html", "src/content", "src/data"]) {
				await copyMissing(path);
			}
		});
		seedPromise = run;
		queue = run.catch(() => {
			if (seedPromise === run) seedPromise = null;
		});
		return run;
	}

	function resolvePath(path) {
		if (typeof path !== "string" || !path || path.includes("\\") || isAbsolute(path)) throw invalidPath();
		const segments = path.split("/");
		if (segments.some((segment) => !segment || segment === "." || segment === "..")) throw invalidPath();
		const full = resolve(base, ...segments);
		const rel = relative(base, full);
		if (!rel || rel.startsWith(`..${sep}`) || rel === ".." || isAbsolute(rel)) throw invalidPath();
		return full;
	}

	async function assertNoSymlink(path) {
		try {
			if ((await lstat(base)).isSymbolicLink()) throw invalidPath();
		} catch (error) {
			if (error.code !== "ENOENT") throw error;
		}
		let current = base;
		for (const segment of relative(base, path).split(sep)) {
			current = join(current, segment);
			try {
				if ((await lstat(current)).isSymbolicLink()) throw invalidPath();
			} catch (error) {
				if (error.code !== "ENOENT") throw error;
			}
		}
	}

	async function head() {
		try {
			return (await readFile(join(base, HEAD_FILE), "utf8")).trim() || "initial";
		} catch (error) {
			if (error.code !== "ENOENT") throw error;
			return "initial";
		}
	}

	async function raw(path) {
		await ensureSeeded();
		const full = resolvePath(path);
		await assertNoSymlink(full);
		try {
			return await readFile(full, "utf8");
		} catch (error) {
			if (error.code === "ENOENT" && seedRoot) {
				try {
					return await readFile(join(seedRoot, path.slice(4)), "utf8");
				} catch (seedError) {
					if (seedError.code === "ENOENT") throw Object.assign(new Error("Content not found"), { status: 404 });
					throw seedError;
				}
			}
			if (error.code === "ENOENT") throw Object.assign(new Error("Content not found"), { status: 404 });
			throw error;
		}
	}

	async function contents(path) {
		await ensureSeeded();
		const full = resolvePath(path);
		await assertNoSymlink(full);
		let entries;
		try {
			entries = await readdir(full, { withFileTypes: true });
		} catch (error) {
			if (error.code === "ENOENT") return [];
			throw error;
		}
		return entries.filter((entry) => !entry.name.startsWith(".") && !entry.isSymbolicLink()).map((entry) => ({
			name: entry.name,
			path: `${path}/${entry.name}`,
			type: entry.isDirectory() ? "dir" : "file",
		})).sort((a, b) => a.name.localeCompare(b.name));
	}

	async function markdown(path) {
		const files = [];
		async function visit(dir) {
			for (const entry of await contents(dir)) {
				if (entry.type === "dir") await visit(entry.path);
				else if (/\.mdx?$/i.test(entry.name)) files.push(entry.path);
			}
		}
		await visit(path);
		return files.sort((a, b) => a.localeCompare(b));
	}

	async function transact(message, mutate, options = {}) {
		const run = queue.then(async () => {
			await mkdir(base, { recursive: true });
			const currentHead = await head();
			if (options.expectHead && options.expectHead !== currentHead) throw Object.assign(new Error("Content changed since it was loaded"), { status: 409 });
			const changes = new Map();
			const repo = {
				read: async (path) => {
					const full = resolvePath(path);
					if (changes.has(path)) return changes.get(path);
					try {
						await assertNoSymlink(full);
						return await readFile(full, "utf8");
					} catch (error) {
						if (error.code === "ENOENT") return null;
						throw error;
					}
				},
				write: (path, content) => {
					resolvePath(path);
					if (!(typeof content === "string" || content instanceof Uint8Array)) throw new TypeError("Content must be text or bytes");
					changes.set(path, content);
				},
				delete: (path) => {
					resolvePath(path);
					changes.set(path, null);
				},
			};
			await mutate(repo);
			const rollback = [];
			try {
				for (const [path, content] of changes) {
					const full = resolvePath(path);
					await assertNoSymlink(full);
					let previous = null;
					try { previous = await readFile(full); } catch (error) { if (error.code !== "ENOENT") throw error; }
					rollback.push({ full, previous });
					if (content === null) {
						await rm(full, { force: true });
						continue;
					}
					await mkdir(dirname(full), { recursive: true });
					const temp = `${full}.${randomUUID()}.tmp`;
					try {
						await writeFile(temp, content);
						await rename(temp, full);
					} finally {
						await rm(temp, { force: true });
					}
				}
				if (options.noHeadUpdate) return { head: currentHead, changed: [...changes.keys()] };
				const nextHead = createHash("sha256").update(`${currentHead}\0${message}\0${randomUUID()}`).digest("hex");
				const tempHead = join(base, `${HEAD_FILE}.${randomUUID()}.tmp`);
				try {
					await writeFile(tempHead, nextHead, "utf8");
					await rename(tempHead, join(base, HEAD_FILE));
				} finally {
					await rm(tempHead, { force: true });
				}
				return { head: nextHead, changed: [...changes.keys()] };
			} catch (error) {
				for (const entry of rollback.reverse()) {
					if (entry.previous === null) await rm(entry.full, { force: true }).catch(() => {});
					else await writeFile(entry.full, entry.previous).catch(() => {});
				}
				throw error;
			}
		});
		queue = run.catch(() => {});
		return run;
	}

	async function files() {
		await ensureSeeded();
		const result = [];
		async function visit(dir) {
			const path = dir ? dir.replaceAll(sep, "/") : "";
			for (const entry of await contents(path || "src")) {
				const rel = path ? `${path}/${entry.name}` : entry.name;
				if (entry.type === "dir") await visit(rel);
				else result.push(rel);
			}
		}
		for (const entry of await readdir(base, { withFileTypes: true }).catch(() => [])) {
			if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
			if (entry.isDirectory()) await visit(entry.name);
			else result.push(entry.name);
		}
		return result.sort();
	}

	async function exportAll() {
		const result = [];
		for (const path of await files()) {
			const full = resolvePath(path);
			await assertNoSymlink(full);
			result.push({ path, base64: (await readFile(full)).toString("base64") });
		}
		return result;
	}

	async function importAll(snapshot) {
		if (!Array.isArray(snapshot)) throw new TypeError("Files must be an array");
		const incoming = new Map();
		for (const item of snapshot) {
			if (!item || typeof item.path !== "string" || typeof item.base64 !== "string") throw invalidPath();
			resolvePath(item.path);
			if (incoming.has(item.path)) throw invalidPath();
			incoming.set(item.path, Uint8Array.from(Buffer.from(item.base64, "base64")));
		}
		const current = await files();
		return transact("import full backup", async (repo) => {
			for (const path of current) if (!incoming.has(path)) repo.delete(path);
			for (const [path, content] of incoming) repo.write(path, content);
		});
	}

	return { head, raw, contents, markdown, files, exportAll, importAll, transact, ensureSeeded };
}




