import { access, cp, mkdir, rm, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const frontendExclusions = new Set([
	"admin", "edge-functions", "cloud-functions", "middleware.js", "package.json",
	"edgeone.json", "release-version.txt", ".prerender",
]);

function deployable(path) {
	const name = basename(path);
	return !name.startsWith(".env") && !/\.(pem|key|pfx|p12)$/i.test(name)
		&& !/\.(test|spec)\.[cm]?[jt]s$/i.test(name);
}

export async function stageFrontend(root) {
	const dist = join(root, "dist");
	const output = join(root, "release", "frontend");
	await access(join(dist, "index.html"));
	await rm(output, { recursive: true, force: true });
	await cp(dist, output, {
		recursive: true,
		filter: (path) => path === dist || (deployable(path) && !frontendExclusions.has(basename(path))),
	});
}

export async function stageBackend(root) {
	const source = join(root, "admin");
	const output = join(root, "release", "backend");
	await Promise.all([
		access(join(source, "dist/index.html")),
		access(join(source, "functions/_shared/vendor/isomorphic-git.bundle.js")),
	]);
	await rm(output, { recursive: true, force: true });
	await mkdir(join(output, "admin/seed/src/config"), { recursive: true });
	const files = ["server.mjs", "content-store.mjs", "functions"];
	await Promise.all([
		...files.map((path) => cp(join(source, path), join(output, "admin", path), { recursive: true, filter: deployable })),
		cp(join(source, "dist"), join(output, "dist/admin"), { recursive: true, filter: deployable }),
		...["config/settings", "config/FooterConfig.html", "content", "data"].map((path) =>
			cp(join(root, "src", path), join(output, "admin/seed/src", path), { recursive: true, filter: deployable })),
		writeFile(join(output, "admin/package.json"), '{"name":"firefly-admin-runtime","private":true,"type":"module"}\n'),
	]);
}

export async function mergeServerRelease(root, version) {
	if (!/^[a-f0-9]{40}$/.test(version ?? "")) throw new Error("Expected a 40-character release ID");
	const release = join(root, "release");
	const output = join(release, "server");
	await Promise.all([
		access(join(release, "frontend/index.html")),
		access(join(release, "backend/dist/admin/index.html")),
		access(join(release, "backend/admin/server.mjs")),
	]);
	await rm(output, { recursive: true, force: true });
	await cp(join(release, "frontend"), join(output, "dist"), { recursive: true });
	await cp(join(release, "backend"), output, { recursive: true });
	await Promise.all(["VERSION", "dist/release-version.txt"].map((path) => writeFile(join(output, path), `${version}\n`)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const root = fileURLToPath(new URL("../../", import.meta.url));
	const [target, version] = process.argv.slice(2);
	if (target === "frontend") await stageFrontend(root);
	else if (target === "backend") await stageBackend(root);
	else if (target === "server") await mergeServerRelease(root, version);
	else throw new Error("Usage: node scripts/server/stage-release.mjs frontend|backend|server [release ID]");
	console.log(`Staged release/${target}`);
}
