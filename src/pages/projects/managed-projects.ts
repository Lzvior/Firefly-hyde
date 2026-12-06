import { definePageIsland } from "@/utils/swup-lifecycle";
import { url } from "@/utils/url-utils";

type ManagedProject = {
	id?: string;
	title?: string;
	description?: string;
	image?: string;
	category?: string;
	techStack?: string[];
	status?: string;
	liveDemo?: string;
	sourceCode?: string;
	visitUrl?: string;
	startDate?: string;
	endDate?: string;
	featured?: boolean;
	tags?: string[];
};
function renderManagedProjects(): void {
	const shell = document.querySelector<HTMLElement>(".page-shell");
	const empty = shell?.querySelector<HTMLElement>(".projects-empty");
	if (!shell || !empty) return;
	fetch(url("/api/public/data/projects"), { cache: "no-store" })
		.then((response) => (response.ok ? response.json() : null))
		.then((payload: { data?: ManagedProject[] } | null) => {
			if (!Array.isArray(payload?.data) || payload.data.length === 0) return;
			let grid = shell.querySelector<HTMLElement>(".card-grid");
			if (!grid) {
				grid = document.createElement("div");
				grid.className = "card-grid";
				grid.style.setProperty("--card-grid-min-width", "320px");
				empty.before(grid);
			}
			const cards = payload.data.map((project) => {
				const id = String(project.id || project.title || "").trim();
				if (!id) return null;
				const card = document.createElement("article");
				card.className = "project-card post-card-wrapper card-base flex flex-col w-full rounded-(--radius-large) overflow-hidden relative";
				card.dataset.status = String(project.status || "");
				card.dataset.tags = (project.tags || project.techStack || []).join(",");
				const imageUrl = project.image ? safeUrl(project.image) : null;
				if (imageUrl) {
					const imageLink = document.createElement("a"); imageLink.href = url(`/projects/${encodeURIComponent(id)}/`); imageLink.className = "project-card-image group relative block aspect-2/1 overflow-hidden mx-4 mt-4 rounded-xl";
					const image = document.createElement("img"); image.src = imageUrl; image.alt = String(project.title || ""); image.loading = "lazy"; image.className = "w-full h-full object-cover transition-transform duration-300 group-hover:scale-110"; imageLink.append(image); card.append(imageLink);
				}
				const body = document.createElement("div"); body.className = "post-card-content p-4 flex flex-col flex-1 min-h-0";
				const title = document.createElement("a"); title.href = url(`/projects/${encodeURIComponent(id)}/`); title.className = "post-card-title font-bold text-[1.35rem] leading-[1.75rem] text-black/90 dark:text-white/90 line-clamp-1"; title.textContent = String(project.title || id);
				const description = document.createElement("p"); description.className = "description mt-2 text-sm text-50 line-clamp-3"; description.textContent = String(project.description || ""); body.append(title, description);
				const tags = project.tags || project.techStack || [];
				if (tags.length) { const list = document.createElement("div"); list.className = "mt-3 flex flex-wrap gap-2"; for (const value of tags.slice(0, 6)) { const tag = document.createElement("span"); tag.className = "tag-item"; tag.textContent = String(value); list.append(tag); } body.append(list); }
				const links = [project.liveDemo || project.visitUrl, project.sourceCode].filter(Boolean);
				if (links.length) { const row = document.createElement("div"); row.className = "mt-4 flex gap-3 text-sm text-(--primary)"; for (const value of links) { const href = safeUrl(value); if (!href) continue; const link = document.createElement("a"); link.href = href; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = href === project.sourceCode ? "源码" : "预览"; row.append(link); } body.append(row); }
				card.append(body); return card;
			}).filter((card): card is HTMLElement => card !== null);
			if (!cards.length) return;
			grid.replaceChildren(...cards);
			empty.classList.add("hidden");
		})
		.catch(() => {});
}
function safeUrl(value: unknown): string | null {
	if (typeof value !== "string" || !value.trim()) return null;
	try {
		const parsed = new URL(value, location.href);
		return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
	} catch { return null; }
}
definePageIsland({ name: "managed-projects", mount: renderManagedProjects });
