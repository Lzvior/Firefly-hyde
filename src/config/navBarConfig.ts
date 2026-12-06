import type { NavBarConfig, NavBarLink } from "../types/navBarConfig";

export const LinkPresets: Record<string, NavBarLink> = {
	Home: { name: "主页", url: "/", icon: "material-symbols:home" },
	Collections: { name: "导航", url: "/collections/", icon: "material-symbols:explore-rounded", pageKey: "collections" },
	PostList: { name: "文档", url: "/list/", icon: "material-symbols:description-rounded", pageKey: "postList" },
	Archive: { name: "归档", url: "/archive/", icon: "material-symbols:archive", pageKey: "archive" },
	Graph: { name: "图谱", url: "/graph/", icon: "material-symbols:hub-rounded", pageKey: "categories" },
	Friends: { name: "友链", url: "/friends/", icon: "material-symbols:link-rounded", pageKey: "friends" },
	Bilibili: { name: "哔哩哔哩", url: "/bilibili/", icon: "fa7-brands:bilibili", pageKey: "bilibili" },
	Music: { name: "音乐", url: "/music/", icon: "material-symbols:music-note-rounded", pageKey: "music" },
	Moments: { name: "朋友圈", url: "/moments/", icon: "material-symbols:rss-feed-rounded", pageKey: "dynamic" },
	Diary: { name: "说说", url: "/moments/diary/", icon: "mdi:wechat", pageKey: "dynamic" },
	Dynamic: { name: "动态", url: "/dynamic/", icon: "material-symbols:bolt-rounded", pageKey: "dynamic" },
	Gallery: { name: "相册", url: "/gallery/", icon: "material-symbols:photo-library", pageKey: "gallery" },
	Devices: { name: "设备", url: "/devices/", icon: "material-symbols:devices", pageKey: "devices" },
	Places: { name: "足迹", url: "/places/", icon: "material-symbols:location-on", pageKey: "places" },
	Projects: { name: "项目", url: "/projects/", icon: "material-symbols:work", pageKey: "projects" },
	Skills: { name: "技能", url: "/skills/", icon: "material-symbols:psychology", pageKey: "skills" },
	Booknav: { name: "书签导航", url: "/booknav/", icon: "material-symbols:bookmarks", pageKey: "booknav" },
	Sponsor: { name: "打赏", url: "/sponsor/", icon: "material-symbols:favorite", pageKey: "sponsor" },
	About: { name: "关于我", url: "/about/", icon: "material-symbols:person", pageKey: "about" },
	Admin: { name: "后台管理", url: "/admin/", icon: "material-symbols:lock", external: false },
};

const links: NavBarLink[] = [
	LinkPresets.Home,
	LinkPresets.Collections,
	{
		name: "文章",
		url: "#",
		icon: "material-symbols:article-rounded",
		children: [LinkPresets.PostList, LinkPresets.Archive, LinkPresets.Graph],
	},
	{
		name: "社交",
		url: "#",
		icon: "material-symbols:group-rounded",
		children: [LinkPresets.Friends, LinkPresets.Bilibili, LinkPresets.Music],
	},
	{
		name: "动态",
		url: "#",
		icon: "material-symbols:bolt-rounded",
		children: [LinkPresets.Moments, LinkPresets.Diary, LinkPresets.Dynamic],
	},
	{
		name: "关于",
		url: "#",
		icon: "material-symbols:person-rounded",
		children: [LinkPresets.Gallery, LinkPresets.Devices, LinkPresets.Places],
	},
	{
		name: "其他",
		url: "#",
		icon: "material-symbols:more-horiz-rounded",
		children: [LinkPresets.Projects, LinkPresets.Skills, LinkPresets.Booknav, LinkPresets.Sponsor, LinkPresets.About],
	},
];

export const navBarConfig: NavBarConfig = { links };
export const navBarSearchConfig = { method: 0 };
