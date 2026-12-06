import { IconDelete, IconEdit, IconPlus, IconRefresh } from "@douyinfe/semi-icons";
import { Banner, Button, Checkbox, Empty, Input, Modal, Popconfirm, Space, Table, TextArea, Toast, Typography } from "@douyinfe/semi-ui";
import type { ColumnProps } from "@douyinfe/semi-ui/lib/es/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { dynamicApi, type DynamicDetail, type DynamicEntry } from "@/api/dynamic";
import { usePageShell } from "@/hooks/usePageShell";

const { Title, Text } = Typography;
type Editor = { path: string; published: string; pinned: boolean; location: string; body: string };
const emptyEditor = (): Editor => ({ path: "", published: new Date().toISOString().slice(0, 16), pinned: false, location: "", body: "" });
function publishNotice(status?: string) {
	if (status === "queued") return "服务器已保存，发布钩子已排队重建。";
	if (status === "manual-deploy-required") return "已保存到服务器目录，静态网站尚未更新，请手动发布。";
	if (status === "realtime-api") return "动态 API 已更新；其他静态页面需重建后才能同步。";
	return "动态内容已提交到当前内容源。";
}

export function DynamicPage() {
	const { pageStyle, stickyStyle } = usePageShell();
	const queryClient = useQueryClient();
	const [editorOpen, setEditorOpen] = useState(false);
	const [editor, setEditor] = useState<Editor>(emptyEditor);
	const [busy, setBusy] = useState(false);
	const query = useQuery({ queryKey: ["dynamic-admin"], queryFn: () => dynamicApi.list() });
	const save = useMutation({
		mutationFn: async () => {
			const path = editor.path.trim();
			if (!/^[^\\/]+(?:\/[^\\/]+)*\.md$/i.test(path) || path.split("/").some((part) => part === "." || part === "..")) throw new Error("文件路径需为安全的 .md 相对路径");
			if (!editor.body.trim()) throw new Error("动态正文不能为空");
			const payload = { frontmatter: { published: new Date(editor.published).toISOString(), pinned: editor.pinned, location: editor.location }, body: editor.body };
			return query.data?.some((item) => item.id === path.replace(/\.md$/i, ""))
				? dynamicApi.update(path, payload)
				: dynamicApi.create({ path, ...payload });
		},
		onSuccess: (result) => { Toast.success(publishNotice(result.publishStatus)); setEditorOpen(false); void queryClient.invalidateQueries({ queryKey: ["dynamic-admin"] }); },
		onError: (error: Error) => Toast.error(error.message || "保存动态失败"),
	});
	const remove = useMutation({
		mutationFn: (path: string) => dynamicApi.remove(path),
		onSuccess: () => { Toast.success("动态已从当前内容源删除"); void queryClient.invalidateQueries({ queryKey: ["dynamic-admin"] }); },
		onError: (error: Error) => Toast.error(error.message || "删除失败"),
	});
	const openNew = () => { setEditor(emptyEditor()); setEditorOpen(true); };
	const openEdit = async (item: DynamicEntry) => {
		setBusy(true);
		try {
			const detail: DynamicDetail = await dynamicApi.get(`${item.id}.md`);
			setEditor({ path: detail.path, published: new Date(detail.frontmatter.published).toISOString().slice(0, 16), pinned: detail.frontmatter.pinned === true, location: String(detail.frontmatter.location || ""), body: detail.body });
			setEditorOpen(true);
		} catch (error) { Toast.error(error instanceof Error ? error.message : "读取动态失败"); }
		finally { setBusy(false); }
	};
	const columns: ColumnProps<DynamicEntry>[] = [
		{ title: "发布时间", dataIndex: "published", width: 180, render: (value: number) => new Date(value).toLocaleString("zh-CN") },
		{ title: "动态", dataIndex: "searchText", render: (_value, record) => <Text ellipsis={{ showTooltip: true }}>{record.searchText || record.id}</Text> },
		{ title: "状态", dataIndex: "pinned", width: 90, render: (value: boolean) => value ? <Text type="warning">置顶</Text> : <Text type="tertiary">普通</Text> },
		{ title: "操作", dataIndex: "id", width: 150, render: (_value, record) => <Space><Button size="small" theme="borderless" icon={<IconEdit />} loading={busy} onClick={() => void openEdit(record)}>编辑</Button><Popconfirm title="删除这条动态？" content="删除会写入当前选择的数据源。" okType="danger" onConfirm={() => remove.mutate(`${record.id}.md`)}><Button size="small" theme="borderless" type="danger" icon={<IconDelete />}>删除</Button></Popconfirm></Space> },
	];
	return <div style={pageStyle}>
		<div style={stickyStyle}>
			<Space style={{ width: "100%", justifyContent: "space-between" }}>
				<Title heading={3} style={{ margin: 0 }}>动态管理</Title>
				<Space><Button icon={<IconRefresh />} loading={query.isFetching} onClick={() => void query.refetch()}>刷新</Button><Button theme="solid" type="primary" icon={<IconPlus />} onClick={openNew}>新建动态</Button></Space>
			</Space>
		</div>
		<Banner type="info" description="动态记录以 Markdown 文件存于当前选择的服务器、GitHub 或 CNB 内容源。服务器实时模式让动态 API 立即更新；静态页面由重建钩子或手动部署更新。" style={{ margin: "16px 0" }} />
		{query.isError ? <Empty title="读取动态失败" description={(query.error as Error)?.message || "请检查内容源配置"}><Button onClick={() => void query.refetch()}>重试</Button></Empty> : <Table columns={columns} dataSource={query.data || []} rowKey="id" loading={query.isLoading} pagination={{ pageSize: 20 }} />}
		<Modal title={editor.path ? "编辑动态" : "新建动态"} visible={editorOpen} confirmLoading={save.isPending} onOk={() => save.mutate()} onCancel={() => setEditorOpen(false)}>
			<Space vertical align="start" style={{ width: "100%" }}>
				<label style={{ width: "100%" }}>相对文件路径<Input value={editor.path} disabled={Boolean(query.data?.some((item) => item.id === editor.path.replace(/\.md$/i, "")))} placeholder="2026/hello.md" onChange={(path) => setEditor({ ...editor, path })} /></label>
				<label style={{ width: "100%" }}>发布时间<Input type="datetime-local" value={editor.published} onChange={(published) => setEditor({ ...editor, published })} /></label>
				<label style={{ width: "100%" }}>地点<Input value={editor.location} onChange={(location) => setEditor({ ...editor, location })} /></label>
				<Checkbox checked={editor.pinned} onChange={(event) => setEditor({ ...editor, pinned: event.target.checked === true })}>置顶</Checkbox>
				<label style={{ width: "100%" }}>Markdown 正文<TextArea rows={12} value={editor.body} onChange={(body) => setEditor({ ...editor, body })} /></label>
			</Space>
		</Modal>
	</div>;
}
