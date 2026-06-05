import {
  AppstoreOutlined,
  BookOutlined,
  DeleteOutlined,
  EditOutlined,
  FileAddOutlined,
  FolderOpenOutlined,
  MessageOutlined,
  MoreOutlined,
  PlusOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import type { MenuProps } from "antd";
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  Dropdown,
  Empty,
  Form,
  Input,
  Layout,
  List,
  Menu,
  Modal,
  Pagination,
  Select,
  Space,
  Spin,
  Switch,
  Table,
  Tooltip,
  Typography,
} from "antd";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

const { Header, Content, Sider } = Layout;
const { Title, Paragraph, Text } = Typography;
const { TextArea } = Input;

type PagePath = "/" | "/index" | "/list/app" | "/list/knowlege" | "/detail/knowlege";
type NavKey = "chat" | "apps" | "knowledge";
type SourceFormat = "manual" | "markdown" | "pdf";
type ChunkLabel = "source" | "note";
type DocumentStatus = "processing" | "completed" | "failed";

type RouteState =
  | { path: "/" }
  | { path: "/index" }
  | { path: "/list/app" }
  | { path: "/list/knowlege" }
  | { path: "/detail/knowlege"; datasetId: number | null };

type LibrarySummary = {
  id: number;
  name: string;
  description: string;
  index_model: string;
  created_at: string;
  document_count: number;
  chunk_count: number;
};

type DocumentSummary = {
  id: number;
  library_id: number;
  title: string;
  source_type: ChunkLabel;
  source_format: SourceFormat;
  processing_status: DocumentStatus;
  processing_error?: string | null;
  is_enabled: boolean;
  created_at: string;
  chunk_count: number;
};

type LibraryDetail = LibrarySummary & {
  documents: DocumentSummary[];
};

type CreateLibraryValues = {
  name: string;
  index_model: string;
  description: string;
};

type CreateDocumentValues = {
  title: string;
  content: string;
  label: ChunkLabel;
};

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";
const PAGE_SIZE = 8;

const navItems: Array<{ key: NavKey; label: string; icon: ReactNode }> = [
  { key: "chat", label: "聊天", icon: <MessageOutlined /> },
  { key: "apps", label: "应用", icon: <AppstoreOutlined /> },
  { key: "knowledge", label: "知识库", icon: <BookOutlined /> },
];

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { detail?: string } | null;
    throw new Error(payload?.detail ?? "Request failed");
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

function getRoute(): RouteState {
  const url = new URL(window.location.href);
  if (url.pathname === "/detail/knowlege") {
    const datasetId = Number(url.searchParams.get("datasetId"));
    return {
      path: "/detail/knowlege",
      datasetId: Number.isFinite(datasetId) ? datasetId : null,
    };
  }
  if (url.pathname === "/list/app") {
    return { path: "/list/app" };
  }
  if (url.pathname === "/list/knowlege") {
    return { path: "/list/knowlege" };
  }
  if (url.pathname === "/index") {
    return { path: "/index" };
  }
  return { path: "/" };
}

function navigateTo(path: PagePath, datasetId?: number) {
  const url =
    path === "/detail/knowlege" && datasetId
      ? `/detail/knowlege?datasetId=${datasetId}`
      : path;
  window.history.pushState({}, "", url);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function navKeyToRoute(key: NavKey): "/list/app" | "/list/knowlege" {
  if (key === "knowledge") {
    return "/list/knowlege";
  }
  return "/list/app";
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

function stripMarkdownExtension(filename: string): string {
  return filename.replace(/\.md$/i, "");
}

function LandingPage() {
  return (
    <Layout className="landing-shell">
      <Header className="landing-header">
        <div className="nav-inner">
          <div className="nav-logo-placeholder" aria-label="logo placeholder" />
          <Space size={28} className="nav-actions">
            <Text className="nav-link">社区</Text>
            <Text className="nav-link">登录</Text>
            <Button className="primary-cta" type="primary" onClick={() => navigateTo("/list/app")}>
              立即开始
            </Button>
          </Space>
        </div>
      </Header>

      <Content className="landing-content">
        <section className="hero-block">
          <Title className="hero-title">让AI更懂你的知识</Title>
          <Paragraph className="hero-subtitle">基于LLM大模型的科研助手</Paragraph>
          <Button
            className="primary-cta hero-cta"
            type="primary"
            size="large"
            onClick={() => navigateTo("/list/app")}
          >
            立即开始
          </Button>
        </section>
      </Content>
    </Layout>
  );
}

function WorkspaceNav(props: { activeNav: NavKey; onChange: (key: NavKey) => void }) {
  return (
    <Sider width={112} className="workspace-sider">
      <div className="workspace-sider-inner">
        {navItems.map((item) => {
          const active = item.key === props.activeNav;
          return (
            <button
              key={item.key}
              type="button"
              className={active ? "nav-tile active" : "nav-tile"}
              onClick={() => props.onChange(item.key)}
            >
              <span className="nav-tile-icon">{item.icon}</span>
              <span className="nav-tile-label">{item.label}</span>
            </button>
          );
        })}
      </div>
    </Sider>
  );
}

function LibraryCreateModal(props: {
  open: boolean;
  initialValues?: CreateLibraryValues;
  title: string;
  confirmText: string;
  loading: boolean;
  onCancel: () => void;
  onSubmit: (values: CreateLibraryValues) => Promise<void>;
}) {
  const [form] = Form.useForm<CreateLibraryValues>();

  useEffect(() => {
    if (props.open) {
      form.setFieldsValue(
        props.initialValues ?? {
          name: "",
          index_model: "text-embedding-3-large",
          description: "",
        }
      );
    }
  }, [props.open, props.initialValues, form]);

  return (
    <Modal
      open={props.open}
      onCancel={props.onCancel}
      footer={null}
      centered
      destroyOnHidden
      className="create-library-modal"
    >
      <div className="modal-header">
        <Title level={4} className="modal-title">
          {props.title}
        </Title>
      </div>

      <Form form={form} layout="vertical" onFinish={(values) => void props.onSubmit(values)}>
        <Form.Item label="知识库名称" name="name" rules={[{ required: true, message: "请输入知识库名称" }]}>
          <Input placeholder="例如：机器学习文献库" size="large" />
        </Form.Item>
        <Form.Item label="索引模型" name="index_model" rules={[{ required: true, message: "请选择索引模型" }]}>
          <Select
            size="large"
            options={[
              { value: "text-embedding-3-large", label: "text-embedding-3-large" },
              { value: "text-embedding-3-small", label: "text-embedding-3-small" },
              { value: "bge-m3", label: "bge-m3" },
            ]}
          />
        </Form.Item>
        <Form.Item label="知识库介绍" name="description">
          <TextArea rows={4} placeholder="这个知识库还没有介绍~" />
        </Form.Item>

        <div className="modal-actions">
          <Button size="large" onClick={props.onCancel}>
            取消
          </Button>
          <Button className="primary-cta modal-confirm" type="primary" size="large" htmlType="submit" loading={props.loading}>
            {props.confirmText}
          </Button>
        </div>
      </Form>
    </Modal>
  );
}

function ListPage(props: { activeNav: NavKey }) {
  const { message } = AntdApp.useApp();
  const [libraries, setLibraries] = useState<LibrarySummary[]>([]);
  const [loadingLibraries, setLoadingLibraries] = useState(false);
  const [librariesError, setLibrariesError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingLibrary, setEditingLibrary] = useState<LibrarySummary | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function loadLibraries() {
    setLoadingLibraries(true);
    setLibrariesError(null);
    try {
      const items = await apiRequest<LibrarySummary[]>("/api/libraries");
      setLibraries(items);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "加载知识库失败";
      setLibrariesError(errorMessage);
      message.error(errorMessage);
    } finally {
      setLoadingLibraries(false);
    }
  }

  useEffect(() => {
    if (props.activeNav === "knowledge") {
      void loadLibraries();
    }
  }, [props.activeNav]);

  async function handleSubmitLibrary(values: CreateLibraryValues) {
    setSubmitting(true);
    try {
      if (editingLibrary) {
        await apiRequest<LibrarySummary>(`/api/libraries/${editingLibrary.id}`, {
          method: "PUT",
          body: JSON.stringify(values),
        });
        message.success("知识库已更新");
      } else {
        await apiRequest<LibrarySummary>("/api/libraries", {
          method: "POST",
          body: JSON.stringify(values),
        });
        message.success("知识库创建成功");
      }
      setModalOpen(false);
      setEditingLibrary(null);
      await loadLibraries();
    } catch (error) {
      message.error(error instanceof Error ? error.message : "知识库保存失败");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteLibrary(libraryId: number) {
    try {
      await apiRequest<void>(`/api/libraries/${libraryId}`, { method: "DELETE" });
      message.success("知识库已删除");
      await loadLibraries();
    } catch (error) {
      message.error(error instanceof Error ? error.message : "删除知识库失败");
    }
  }

  function openCreateModal() {
    setEditingLibrary(null);
    setModalOpen(true);
  }

  function openEditModal(library: LibrarySummary) {
    setEditingLibrary(library);
    setModalOpen(true);
  }

  function renderAppsPanel() {
    return (
      <section className="workspace-panel">
        <div className="panel-header">
          <Title level={3} className="panel-title">
            我的应用
          </Title>
          <Button className="panel-action" icon={<PlusOutlined />}>
            新建
          </Button>
        </div>

        <div className="cards-grid">
          <Card className="soft-card">
            <Title level={4}>文献速读助手</Title>
            <Paragraph>应用列表页已经成型，下一步可以继续把 Agent 创建能力接上。</Paragraph>
          </Card>
          <Card className="soft-card">
            <Title level={4}>知识提炼助手</Title>
            <Paragraph>布局遵循常见 Agent 工作台风格，右侧区后续可复用为应用详情区域。</Paragraph>
          </Card>
        </div>
      </section>
    );
  }

  function renderKnowledgePanel() {
    return (
      <section className="workspace-panel">
        <div className="panel-header">
          <Title level={3} className="panel-title">
            我的知识库
          </Title>
          <Button className="panel-action" icon={<PlusOutlined />} onClick={openCreateModal}>
            新建
          </Button>
        </div>

        {librariesError ? (
          <Alert
            className="page-alert"
            type="error"
            showIcon
            message="知识库加载失败"
            description={librariesError}
          />
        ) : null}

        {libraries.length === 0 && !loadingLibraries ? (
          <div className="knowledge-empty">
            <Text className="empty-text">还没有知识库，快去创建一个吧！</Text>
          </div>
        ) : (
          <List
            loading={loadingLibraries}
            grid={{ gutter: 18, xs: 1, md: 2, xl: 3 }}
            dataSource={libraries}
            renderItem={(item) => {
              const menuItems: MenuProps["items"] = [
                {
                  key: "edit",
                  icon: <EditOutlined />,
                  label: "编辑知识库",
                  onClick: () => openEditModal(item),
                },
                {
                  key: "delete",
                  icon: <DeleteOutlined />,
                  danger: true,
                  label: "删除知识库",
                  onClick: () => void handleDeleteLibrary(item.id),
                },
              ];

              return (
                <List.Item>
                  <Card
                    className="soft-card knowledge-card clickable-card"
                    onClick={() => navigateTo("/detail/knowlege", item.id)}
                  >
                    <Space direction="vertical" size={10} className="knowledge-card-content">
                      <Title level={4}>{item.name}</Title>
                      <Text type="secondary">{item.description || "这个知识库还没有介绍~"}</Text>
                      <Space size={10}>
                        <span className="stat-pill">{item.document_count} 文档</span>
                        <span className="stat-pill">{item.chunk_count} chunks</span>
                      </Space>
                      <div className="knowledge-card-footer">
                        <Text type="secondary">{item.index_model}</Text>
                        <div className="card-more-wrap" onClick={(event) => event.stopPropagation()}>
                          <Dropdown menu={{ items: menuItems }} trigger={["click"]}>
                            <Button type="text" className="more-button" icon={<MoreOutlined />} />
                          </Dropdown>
                        </div>
                      </div>
                    </Space>
                  </Card>
                </List.Item>
              );
            }}
          />
        )}

        <LibraryCreateModal
          open={modalOpen}
          initialValues={
            editingLibrary
              ? {
                  name: editingLibrary.name,
                  description: editingLibrary.description,
                  index_model: editingLibrary.index_model,
                }
              : undefined
          }
          title={editingLibrary ? "编辑知识库" : "创建一个知识库"}
          confirmText={editingLibrary ? "确认保存" : "确认创建"}
          loading={submitting}
          onCancel={() => {
            setModalOpen(false);
            setEditingLibrary(null);
          }}
          onSubmit={handleSubmitLibrary}
        />
      </section>
    );
  }

  function renderChatPanel() {
    return (
      <section className="workspace-panel">
        <div className="panel-header">
          <Title level={3} className="panel-title">
            聊天
          </Title>
        </div>
        <div className="chat-placeholder">
          <Empty description="聊天界面将在下一步接入" />
        </div>
      </section>
    );
  }

  return (
    <Layout className="workspace-shell">
      <WorkspaceNav
        activeNav={props.activeNav}
        onChange={(key) => {
          navigateTo(navKeyToRoute(key));
        }}
      />
      <Layout className="workspace-main">
        <Content className="workspace-content">
          {props.activeNav === "apps" ? renderAppsPanel() : null}
          {props.activeNav === "knowledge" ? renderKnowledgePanel() : null}
          {props.activeNav === "chat" ? renderChatPanel() : null}
        </Content>
      </Layout>
    </Layout>
  );
}

function DetailPage(props: { datasetId: number | null }) {
  const { message } = AntdApp.useApp();
  const [library, setLibrary] = useState<LibraryDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [editingName, setEditingName] = useState(false);
  const [editingDescription, setEditingDescription] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [documentModalOpen, setDocumentModalOpen] = useState(false);
  const [documentSubmitting, setDocumentSubmitting] = useState(false);
  const [documentForm] = Form.useForm<CreateDocumentValues>();
  const markdownInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  async function loadLibrary() {
    if (!props.datasetId) {
      setLibrary(null);
      setDetailError("缺少有效的知识库 datasetId");
      setLoading(false);
      return;
    }
    setLoading(true);
    setDetailError(null);
    try {
      const detail = await apiRequest<LibraryDetail>(`/api/libraries/${props.datasetId}`);
      setLibrary(detail);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "加载知识库详情失败";
      setDetailError(errorMessage);
      message.error(errorMessage);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadLibrary();
  }, [props.datasetId]);

  const filteredDocuments = useMemo(() => {
    if (!library) {
      return [];
    }
    return library.documents.filter((item) =>
      item.title.toLowerCase().includes(query.trim().toLowerCase())
    );
  }, [library, query]);

  const pagedDocuments = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredDocuments.slice(start, start + PAGE_SIZE);
  }, [filteredDocuments, page]);

  useEffect(() => {
    setPage(1);
  }, [query, props.datasetId]);

  async function saveLibraryConfig(patch: Partial<CreateLibraryValues>) {
    if (!library) {
      return;
    }
    setSavingConfig(true);
    try {
      const updated = await apiRequest<LibrarySummary>(`/api/libraries/${library.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: patch.name ?? library.name,
          description: patch.description ?? library.description,
          index_model: patch.index_model ?? library.index_model,
        }),
      });
      setLibrary((current) =>
        current
          ? {
              ...current,
              name: updated.name,
              description: updated.description,
              index_model: updated.index_model,
            }
          : current
      );
      message.success("知识库配置已更新");
    } catch (error) {
      message.error(error instanceof Error ? error.message : "更新知识库配置失败");
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleToggleDocument(item: DocumentSummary, checked: boolean) {
    try {
      const updated = await apiRequest<DocumentSummary>(
        `/api/libraries/${item.library_id}/documents/${item.id}/settings`,
        {
          method: "PATCH",
          body: JSON.stringify({ is_enabled: checked }),
        }
      );
      setLibrary((current) =>
        current
          ? {
              ...current,
              documents: current.documents.map((doc) => (doc.id === item.id ? updated : doc)),
            }
          : current
      );
    } catch (error) {
      message.error(error instanceof Error ? error.message : "切换启用状态失败");
    }
  }

  async function handleDeleteDocument(item: DocumentSummary) {
    try {
      await apiRequest<void>(`/api/libraries/${item.library_id}/documents/${item.id}`, {
        method: "DELETE",
      });
      message.success("文件已删除");
      await loadLibrary();
    } catch (error) {
      message.error(error instanceof Error ? error.message : "删除文件失败");
    }
  }

  async function handleCreateManualDocument(values: CreateDocumentValues) {
    if (!library) {
      return;
    }
    setDocumentSubmitting(true);
    try {
      await apiRequest(`/api/libraries/${library.id}/documents`, {
        method: "POST",
        body: JSON.stringify({
          ...values,
          source_format: "manual",
        }),
      });
      message.success("文件已创建");
      setDocumentModalOpen(false);
      documentForm.resetFields();
      await loadLibrary();
    } catch (error) {
      message.error(error instanceof Error ? error.message : "创建文件失败");
    } finally {
      setDocumentSubmitting(false);
    }
  }

  async function handleMarkdownImport(file: File) {
    if (!library) {
      return;
    }
    try {
      const content = await file.text();
      await apiRequest(`/api/libraries/${library.id}/documents`, {
        method: "POST",
        body: JSON.stringify({
          title: stripMarkdownExtension(file.name),
          content,
          label: "source",
          source_format: "markdown",
        }),
      });
      message.success(`Markdown ${file.name} 已导入`);
      await loadLibrary();
    } catch (error) {
      message.error(error instanceof Error ? error.message : "Markdown 导入失败");
    }
  }

  async function handlePdfImport(file: File) {
    if (!library) {
      return;
    }
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("label", "source");
      const response = await fetch(`${API_BASE_URL}/api/libraries/${library.id}/documents/import-pdf`, {
        method: "POST",
        body: formData,
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { detail?: string } | null;
        throw new Error(payload?.detail ?? "PDF 导入失败");
      }
      message.success(`PDF ${file.name} 已导入`);
      await loadLibrary();
    } catch (error) {
      message.error(error instanceof Error ? error.message : "PDF 导入失败");
    }
  }

  const importMenu = (
    <Menu
      items={[
        {
          key: "manual",
          icon: <FileAddOutlined />,
          label: "新建文本文件",
          onClick: () => setDocumentModalOpen(true),
        },
        {
          key: "markdown",
          icon: <PlusOutlined />,
          label: "导入 Markdown",
          onClick: () => markdownInputRef.current?.click(),
        },
        {
          key: "pdf",
          icon: <FolderOpenOutlined />,
          label: "导入 PDF",
          onClick: () => pdfInputRef.current?.click(),
        },
      ]}
    />
  );

  const columns = [
    {
      title: "名称",
      dataIndex: "title",
      key: "title",
      render: (value: string) => <Text strong>{value}</Text>,
    },
    {
      title: "数据量",
      dataIndex: "chunk_count",
      key: "chunk_count",
      render: (value: number) => <Text>{value}</Text>,
    },
    {
      title: "创建时间",
      dataIndex: "created_at",
      key: "created_at",
      render: (value: string) => <Text>{formatDate(value)}</Text>,
    },
    {
      title: "状态",
      dataIndex: "processing_status",
      key: "processing_status",
      render: (_: DocumentStatus, item: DocumentSummary) => {
        if (item.processing_status === "processing") {
          return <Text className="status-text processing">处理中</Text>;
        }
        if (item.processing_status === "failed") {
          return (
            <Tooltip title={item.processing_error || "处理失败"}>
              <Text className="status-text failed">处理异常</Text>
            </Tooltip>
          );
        }
        return <Text className="status-text completed">处理完成</Text>;
      },
    },
    {
      title: "启用",
      dataIndex: "is_enabled",
      key: "is_enabled",
      render: (_: boolean, item: DocumentSummary) => (
        <Switch checked={item.is_enabled} onChange={(checked) => void handleToggleDocument(item, checked)} />
      ),
    },
    {
      title: "",
      key: "more",
      render: (_: unknown, item: DocumentSummary) => (
        <Dropdown
          menu={{
            items: [
              {
                key: "delete",
                icon: <DeleteOutlined />,
                danger: true,
                label: "删除",
                onClick: () => void handleDeleteDocument(item),
              },
            ],
          }}
          trigger={["click"]}
        >
          <Button type="text" className="more-button" icon={<MoreOutlined />} />
        </Dropdown>
      ),
    },
  ];

  return (
    <Layout className="workspace-shell">
      <WorkspaceNav
        activeNav="knowledge"
        onChange={(key) => {
          navigateTo(navKeyToRoute(key));
        }}
      />
      <Layout className="workspace-main">
        <Content className="workspace-content">
          {loading || !library ? (
            detailError ? (
              <section className="workspace-panel detail-main-panel">
                <Alert
                  className="page-alert"
                  type="error"
                  showIcon
                  message="知识库详情加载失败"
                  description={detailError}
                />
              </section>
            ) : (
              <div className="detail-loading">
                <Spin size="large" />
              </div>
            )
          ) : (
            <div className="detail-grid">
              <section className="workspace-panel detail-main-panel">
                <div className="detail-breadcrumb">
                  <button
                    type="button"
                    className="breadcrumb-link"
                    onClick={() => navigateTo("/list/knowlege")}
                  >
                    根目录
                  </button>
                  <span className="breadcrumb-separator">/</span>
                  <span className="breadcrumb-current">{library.name}</span>
                </div>

                <div className="detail-divider" />

                <div className="panel-header file-header">
                  <Title level={4} className="file-title">
                    文件({filteredDocuments.length})
                  </Title>
                  <Space>
                    <Input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      prefix={<SearchOutlined />}
                      placeholder="搜索文件"
                      className="search-input"
                    />
                    <Dropdown overlay={importMenu} trigger={["click"]}>
                      <Button className="primary-cta list-create-button" type="primary">
                        新建/导入
                      </Button>
                    </Dropdown>
                  </Space>
                </div>

                <Table
                  rowKey="id"
                  columns={columns}
                  dataSource={pagedDocuments}
                  pagination={false}
                  className="file-table"
                />

                {filteredDocuments.length > PAGE_SIZE ? (
                  <div className="pagination-wrap">
                    <Pagination
                      current={page}
                      pageSize={PAGE_SIZE}
                      total={filteredDocuments.length}
                      onChange={setPage}
                    />
                  </div>
                ) : null}

                <input
                  ref={markdownInputRef}
                  type="file"
                  accept=".md,text/markdown"
                  className="hidden-input"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) {
                      void handleMarkdownImport(file);
                    }
                  }}
                />
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  className="hidden-input"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) {
                      void handlePdfImport(file);
                    }
                  }}
                />

                <Modal
                  open={documentModalOpen}
                  onCancel={() => setDocumentModalOpen(false)}
                  footer={null}
                  centered
                  destroyOnHidden
                  className="create-library-modal"
                >
                  <div className="modal-header">
                    <Title level={4} className="modal-title">
                      新建文件
                    </Title>
                  </div>
                  <Form
                    form={documentForm}
                    layout="vertical"
                    initialValues={{ title: "", content: "", label: "source" }}
                    onFinish={(values) => void handleCreateManualDocument(values)}
                  >
                    <Form.Item label="名称" name="title" rules={[{ required: true, message: "请输入名称" }]}>
                      <Input size="large" />
                    </Form.Item>
                    <Form.Item label="标签" name="label">
                      <Select
                        size="large"
                        options={[
                          { value: "source", label: "Source 原文" },
                          { value: "note", label: "Note 笔记" },
                        ]}
                      />
                    </Form.Item>
                    <Form.Item label="内容" name="content" rules={[{ required: true, message: "请输入内容" }]}>
                      <TextArea rows={8} />
                    </Form.Item>
                    <div className="modal-actions">
                      <Button size="large" onClick={() => setDocumentModalOpen(false)}>
                        取消
                      </Button>
                      <Button className="primary-cta modal-confirm" type="primary" size="large" htmlType="submit" loading={documentSubmitting}>
                        确认创建
                      </Button>
                    </div>
                  </Form>
                </Modal>
              </section>

              <aside className="workspace-panel detail-side-panel">
                <div className="config-block">
                  <div className="config-title-row">
                    {editingName ? (
                      <Input.Search
                        enterButton="保存"
                        defaultValue={library.name}
                        loading={savingConfig}
                        onSearch={(value) => {
                          void saveLibraryConfig({ name: value });
                          setEditingName(false);
                        }}
                      />
                    ) : (
                      <>
                        <Title level={4} className="config-name-inline">
                          {library.name}
                        </Title>
                        <Button
                          type="text"
                          icon={<EditOutlined />}
                          onClick={() => setEditingName(true)}
                        />
                      </>
                    )}
                  </div>
                </div>

                <div className="config-block">
                  <Text className="config-label">知识库介绍</Text>
                  {editingDescription ? (
                    <Input.TextArea
                      autoFocus
                      autoSize={{ minRows: 4, maxRows: 6 }}
                      defaultValue={library.description || "这个知识库还没有介绍~"}
                      onBlur={(event) => {
                        void saveLibraryConfig({ description: event.target.value });
                        setEditingDescription(false);
                      }}
                    />
                  ) : (
                    <Paragraph
                      className="config-description editable-description"
                      onClick={() => setEditingDescription(true)}
                    >
                      {library.description || "这个知识库还没有介绍~"}
                    </Paragraph>
                  )}
                </div>

                <div className="config-block">
                  <Text className="config-label">索引模型</Text>
                  <Select
                    className="config-select"
                    size="large"
                    value={library.index_model}
                    onChange={(value) => void saveLibraryConfig({ index_model: value })}
                    options={[
                      { value: "text-embedding-3-large", label: "text-embedding-3-large" },
                      { value: "text-embedding-3-small", label: "text-embedding-3-small" },
                      { value: "bge-m3", label: "bge-m3" },
                    ]}
                  />
                </div>
              </aside>
            </div>
          )}
        </Content>
      </Layout>
    </Layout>
  );
}

function AppContent() {
  const [route, setRoute] = useState<RouteState>(getRoute());

  useEffect(() => {
    const handlePopState = () => setRoute(getRoute());
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  if (route.path === "/list/app") {
    return <ListPage activeNav="apps" />;
  }
  if (route.path === "/list/knowlege") {
    return <ListPage activeNav="knowledge" />;
  }
  if (route.path === "/detail/knowlege") {
    return <DetailPage datasetId={route.datasetId} />;
  }
  return <LandingPage />;
}

export default function App() {
  return (
    <AntdApp>
      <AppContent />
    </AntdApp>
  );
}
