import { definePageIsland } from "@/utils/swup-lifecycle";

type ManagedMoment = {
	id?: string;
	date?: string;
	published?: string;
	createdAt?: string;
	content?: string;
	body?: string;
	author?: string;
	avatar?: string;
	location?: string;
	pinned?: boolean;
	images?: string[];
	tags?: string[];
};

function safeImageUrl(value: unknown): string | null {
	if (typeof value !== "string" || !value.trim()) return null;
	const raw = value.trim();
	if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
	try {
		const parsed = new URL(raw, location.href);
		return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
	} catch {
		return null;
	}
}

function initManagedMoments(): void {
	const feed = document.getElementById("moments-feed");
	if (!feed) return;
	const endpoint = new URL("/api/public/moments", location.origin);
	fetch(endpoint, { cache: "no-store" })
		.then((response) => (response.ok ? response.json() : null))
		.then((payload: { moments?: ManagedMoment[] } | null) => {
			const items = Array.isArray(payload?.moments) ? payload.moments : [];
			if (!items.length) return;
			const dateValue = (item: ManagedMoment) => {
				const date = new Date(item.date || item.published || item.createdAt || 0);
				return Number.isNaN(date.getTime()) ? new Date(0) : date;
			};
			const sorted = items.slice().sort((a, b) => dateValue(b).getTime() - dateValue(a).getTime());
			const render = (item: ManagedMoment) => {
				const date = dateValue(item);
				const row = document.createElement("div");
				row.className = "wx-feed-item";
				row.dataset.published = date.toISOString();
				const card = document.createElement("article");
				card.className = "moment-card group";
				const accent = document.createElement("div"); accent.className = "card-accent-bar"; card.append(accent);
				const header = document.createElement("div"); header.className = "card-header";
				const avatar = document.createElement("div"); avatar.className = "card-avatar";
				const image = document.createElement("img"); image.className = "avatar-img"; image.loading = "lazy"; image.alt = String(item.author || "匿名"); image.src = safeImageUrl(item.avatar) || "/assets/images/avatar.webp"; avatar.append(image);
				const profile = document.createElement("div"); profile.className = "card-user-info";
				const user = document.createElement("div"); user.className = "user-row";
				const name = document.createElement("span"); name.className = "user-name"; name.textContent = String(item.author || "匿名"); user.append(name);
				if (item.pinned) { const badge = document.createElement("span"); badge.className = "pinned-badge"; badge.textContent = "置顶"; user.append(badge); }
				const meta = document.createElement("div"); meta.className = "meta-row";
				const time = document.createElement("time"); time.dateTime = date.toISOString(); time.textContent = date.toLocaleString("zh-CN"); meta.append(time);
				if (item.location) { const locationNode = document.createElement("span"); locationNode.className = "location"; locationNode.textContent = String(item.location); meta.append(locationNode); }
				profile.append(user, meta); header.append(avatar, profile); card.append(header);
				const content = document.createElement("div"); content.className = "card-content";
				const text = document.createElement("div"); text.className = "moment-markdown dark:text-neutral-100";
				const body = document.createElement("div"); body.className = "moment-markdown-content"; body.textContent = String(item.content || item.body || ""); text.append(body); content.append(text);
				const pictures = Array.isArray(item.images) ? item.images.map(safeImageUrl).filter((src): src is string => src !== null) : [];
				if (pictures.length) { const grid = document.createElement("div"); grid.className = `wx-pimgs wx-pimgs-${Math.min(pictures.length, 9)}`; for (const src of pictures.slice(0, 9)) { const img = document.createElement("img"); img.src = src; img.loading = "lazy"; img.alt = ""; img.className = "wx-pinned-img"; grid.append(img); } content.append(grid); }
				card.append(content);
				if (Array.isArray(item.tags) && item.tags.length) { const tags = document.createElement("div"); tags.className = "card-tags"; for (const tag of item.tags) { const span = document.createElement("span"); span.className = "tag-item"; span.textContent = `#${tag}`; tags.append(span); } card.append(tags); }
				row.append(card); return row;
			};
			feed.replaceChildren(...sorted.filter((item) => !item.pinned).map(render));
			const pinned = sorted.filter((item) => item.pinned);
			const pinnedBlock = document.getElementById("pinned-block");
			const pinnedItems = document.getElementById("pinned-items");
			if (pinnedBlock && pinnedItems && pinned.length) {
				pinnedBlock.style.display = "";
				pinnedItems.replaceChildren(...pinned.map((item) => {
					const preview = document.createElement("div"); preview.className = "wx-pinned-preview";
					const previewText = document.createElement("p"); previewText.className = "wx-ptxt"; previewText.textContent = String(item.content || item.body || "").slice(0, 60); preview.append(previewText); return preview;
				}));
			}
		})
		.catch(() => {});
}

definePageIsland({ name: "managed-moments-feed", mount: initManagedMoments });
