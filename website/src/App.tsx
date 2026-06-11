import {
  AppstoreOutlined,
  ArrowLeftOutlined,
  BookOutlined,
  CloudUploadOutlined,
  DeleteOutlined,
  EditOutlined,
  FilePdfOutlined,
  FileTextOutlined,
  FileWordOutlined,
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
  InputNumber,
  Layout,
  List,
  Modal,
  Pagination,
  Select,
  Space,
  Spin,
  Switch,
  Table,
  Tooltip,
  Typography,
  Progress,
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
type ChunkingStrategy = "fixed_size" | "recursive" | "semantic";

type RouteState =
  | { path: "/" }
  | { path: "/index" }
  | { path: "/list/app" }
  | { path: "/list/knowlege" }
  | { path: "/detail/knowlege"; datasetId: number | null; label: string | null };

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

type ImportSource = "local" | "custom";
type UploadFlowStep = 0 | 1 | 2;
type UploadFlowFile = {
  id: string;
  name: string;
  size: number;
  progress: number;
  file: File;
};

type ChunkingFieldDescriptor = {
  key: string;
  label: string;
  input_type: string;
  help_text: string;
  min_value?: number | null;
  max_value?: number | null;
  step?: number | null;
  placeholder?: string | null;
  default_value?: number | string | null;
};

type ChunkingStrategyDescriptor = {
  key: ChunkingStrategy;
  label: string;
  description: string;
  recommended_for: string[];
  parameter_hints: string[];
  fields: ChunkingFieldDescriptor[];
};

type ChunkingOptions = {
  strategy: ChunkingStrategy;
  max_chunk_size: number;
  chunk_overlap: number;
  min_chunk_length: number;
  separators: string[];
  sentence_window_size: number;
};

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";
const PAGE_SIZE = 8;
const EMBEDDING_MODEL_OPTIONS = [{ value: "bge-m3", label: "bge-m3" }];
const DEFAULT_CHUNKING_OPTIONS: ChunkingOptions = {
  strategy: "recursive",
  max_chunk_size: 1200,
  chunk_overlap: 120,
  min_chunk_length: 200,
  separators: ["\n\n", "\n", "。", "！", "？", ". ", " "],
  sentence_window_size: 6,
};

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
    const label = url.searchParams.get("label");
    return {
      path: "/detail/knowlege",
      datasetId: Number.isFinite(datasetId) ? datasetId : null,
      label,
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

function navigateTo(path: PagePath, datasetId?: number, label?: string | null) {
  const url =
    path === "/detail/knowlege" && datasetId
      ? `/detail/knowlege?datasetId=${datasetId}${label ? `&label=${label}` : ""}`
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

function formatFileSize(size: number): string {
  const mb = size / (1024 * 1024);
  if (mb >= 1) {
    return `${mb.toFixed(2)}MB`;
  }
  return `${Math.max(1, Math.round(size / 1024))}KB`;
}

function chunkingOptionsToTextarea(separators: string[]): string {
  return separators
    .map((item) => {
      if (item === "\n\n") {
        return "\\n\\n";
      }
      if (item === "\n") {
        return "\\n";
      }
      if (item === " ") {
        return "空格";
      }
      return item;
    })
    .join("\n");
}

function textareaToSeparators(value: string): string[] {
  return value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      if (item === "\\n\\n") {
        return "\n\n";
      }
      if (item === "\\n") {
        return "\n";
      }
      if (item === "空格") {
        return " ";
      }
      return item;
    });
}

function getFileTypeIcon(filename: string) {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".pdf")) {
    return <FilePdfOutlined className="file-type-icon pdf" />;
  }
  if (lower.endsWith(".docx")) {
    return <FileWordOutlined className="file-type-icon docx" />;
  }
  return <FileTextOutlined className="file-type-icon text" />;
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
          index_model: "bge-m3",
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
          <Select size="large" options={EMBEDDING_MODEL_OPTIONS} />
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

function DetailPage(props: { datasetId: number | null; label: string | null }) {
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
  const [sourceModalOpen, setSourceModalOpen] = useState(false);
  const [selectedImportSource, setSelectedImportSource] = useState<ImportSource>("local");
  const [sourceFlowStep, setSourceFlowStep] = useState<UploadFlowStep>(0);
  const [sourceFiles, setSourceFiles] = useState<UploadFlowFile[]>([]);
  const [isDragActive, setIsDragActive] = useState(false);
  const [chunkingStrategies, setChunkingStrategies] = useState<ChunkingStrategyDescriptor[]>([]);
  const [chunkingLoading, setChunkingLoading] = useState(false);
  const [chunkingError, setChunkingError] = useState<string | null>(null);
  const [chunkingOptions, setChunkingOptions] = useState<ChunkingOptions>(DEFAULT_CHUNKING_OPTIONS);
  const [sourceImportSubmitting, setSourceImportSubmitting] = useState(false);
  const [documentForm] = Form.useForm<CreateDocumentValues>();
  const markdownInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const localFileInputRef = useRef<HTMLInputElement>(null);
  const sourceFlowInputRef = useRef<HTMLInputElement>(null);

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

  useEffect(() => {
    if (props.label !== "source") {
      setSourceFlowStep(0);
      setSourceFiles([]);
      setChunkingError(null);
      setChunkingOptions(DEFAULT_CHUNKING_OPTIONS);
      return;
    }

    async function loadChunkingStrategies() {
      setChunkingLoading(true);
      setChunkingError(null);
      try {
        const items = await apiRequest<ChunkingStrategyDescriptor[]>("/api/libraries/chunking/options");
        setChunkingStrategies(items);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : "加载分块参数失败";
        setChunkingError(errorMessage);
      } finally {
        setChunkingLoading(false);
      }
    }

    void loadChunkingStrategies();
  }, [props.label]);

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

  useEffect(() => {
    const pendingFiles = sourceFiles.filter((item) => item.progress < 100);
    if (pendingFiles.length === 0) {
      return;
    }

    const timer = window.setInterval(() => {
      setSourceFiles((current) =>
        current.map((item) =>
          item.progress >= 100
            ? item
            : { ...item, progress: Math.min(item.progress + 10, 100) }
        )
      );
    }, 200);

    return () => window.clearInterval(timer);
  }, [sourceFiles]);

  const activeChunkingStrategy = useMemo(
    () => chunkingStrategies.find((item) => item.key === chunkingOptions.strategy) ?? null,
    [chunkingOptions.strategy, chunkingStrategies]
  );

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

  async function handleTextImport(file: File) {
    if (!library) {
      return;
    }
    try {
      const content = await file.text();
      await apiRequest(`/api/libraries/${library.id}/documents`, {
        method: "POST",
        body: JSON.stringify({
          title: file.name.replace(/\.[^.]+$/, ""),
          content,
          label: "source",
          source_format: "manual",
        }),
      });
      message.success(`TXT ${file.name} 已导入`);
      await loadLibrary();
    } catch (error) {
      message.error(error instanceof Error ? error.message : "TXT 导入失败");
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

  async function handleLocalFileSelection(file: File) {
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith(".pdf")) {
      await handlePdfImport(file);
      return;
    }
    if (lowerName.endsWith(".md")) {
      await handleMarkdownImport(file);
      return;
    }
    if (lowerName.endsWith(".txt")) {
      await handleTextImport(file);
      return;
    }
    message.warning("当前前端已开放 DOCX 入口，但后端暂未接入 DOCX 解析。");
  }

  function handleConfirmImportSource() {
    if (!library) {
      return;
    }
    if (selectedImportSource === "custom") {
      setSourceModalOpen(false);
      navigateTo("/detail/knowlege", library.id, "note");
      return;
    }
    setSourceFlowStep(0);
    setSourceFiles([]);
    setSourceModalOpen(false);
    navigateTo("/detail/knowlege", library.id, "source");
  }

  function handleSourceFlowFiles(fileList: FileList) {
    const selectedFiles = Array.from(fileList);
    const oversizedFiles = selectedFiles.filter((file) => file.size > 50 * 1024 * 1024);
    if (oversizedFiles.length > 0) {
      message.warning("存在超过 50MB 的文件，已自动跳过。");
    }

    setSourceFiles((current) => {
      const currentKeys = new Set(current.map((item) => `${item.name}-${item.size}`));
      const availableSlots = Math.max(0, 5 - current.length);
      const nextFiles = selectedFiles
        .filter((file) => file.size <= 50 * 1024 * 1024)
        .filter((file) => !currentKeys.has(`${file.name}-${file.size}`))
        .slice(0, availableSlots)
        .map((file) => ({
          id: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`,
          name: file.name,
          size: file.size,
          progress: 0,
          file,
        }));

      if (nextFiles.length === 0 && current.length >= 5) {
        message.warning("单次最多上传 5 个文件。");
      }

      return [...current, ...nextFiles];
    });
  }

  function updateChunkingNumericOption(key: keyof ChunkingOptions, value: number | null) {
    if (value === null) {
      return;
    }
    setChunkingOptions((current) => ({ ...current, [key]: value }));
  }

  function updateChunkingStrategy(strategy: ChunkingStrategy) {
    setChunkingOptions((current) => ({ ...current, strategy }));
  }

  function buildChunkingPayload() {
    return {
      ...chunkingOptions,
      separators: chunkingOptions.separators.length > 0 ? chunkingOptions.separators : DEFAULT_CHUNKING_OPTIONS.separators,
    };
  }

  async function importSourceFlowFile(file: File) {
    if (!library) {
      return;
    }

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith(".pdf")) {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("label", "source");
      formData.append("chunking_options", JSON.stringify(buildChunkingPayload()));
      const response = await fetch(`${API_BASE_URL}/api/libraries/${library.id}/documents/import-pdf`, {
        method: "POST",
        body: formData,
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { detail?: string } | null;
        throw new Error(payload?.detail ?? `${file.name} 导入失败`);
      }
      return;
    }

    if (lowerName.endsWith(".md") || lowerName.endsWith(".txt")) {
      const content = await file.text();
      await apiRequest(`/api/libraries/${library.id}/documents`, {
        method: "POST",
        body: JSON.stringify({
          title: file.name.replace(/\.[^.]+$/, ""),
          content,
          label: "source",
          source_format: lowerName.endsWith(".md") ? "markdown" : "manual",
          chunking_options: buildChunkingPayload(),
        }),
      });
      return;
    }

    throw new Error(`${file.name} 暂未接入后端解析，目前仅支持 PDF、TXT、MD。`);
  }

  async function handleSubmitSourceImport() {
    if (!library || sourceFiles.length === 0) {
      return;
    }

    setSourceImportSubmitting(true);
    const failedItems: string[] = [];

    try {
      for (const item of sourceFiles) {
        try {
          await importSourceFlowFile(item.file);
        } catch (error) {
          failedItems.push(error instanceof Error ? error.message : `${item.name} 导入失败`);
        }
      }

      if (failedItems.length === sourceFiles.length) {
        throw new Error(failedItems.join("；"));
      }

      if (failedItems.length > 0) {
        message.warning(`部分文件未导入：${failedItems.join("；")}`);
      } else {
        message.success("文件已导入知识库");
      }

      setSourceFiles([]);
      setSourceFlowStep(0);
      await loadLibrary();
      navigateTo("/detail/knowlege", library.id);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "文件导入失败");
    } finally {
      setSourceImportSubmitting(false);
    }
  }

  function renderFlowSteps(activeStep: UploadFlowStep) {
    return (
      <div className="flow-steps-bar">
        {["选择文件", "参数设置", "确认上传"].map((step, index) => {
          const active = index === activeStep;
          return (
            <div className="flow-step" key={step}>
              <span className={active ? "flow-step-dot active" : "flow-step-dot"} />
              <span className={active ? "flow-step-label active" : "flow-step-label"}>{step}</span>
              {index < 2 ? <span className="flow-step-line" /> : null}
            </div>
          );
        })}
      </div>
    );
  }

  function renderChunkingField(field: ChunkingFieldDescriptor) {
    if (field.key === "separators") {
      return (
        <TextArea
          value={chunkingOptionsToTextarea(chunkingOptions.separators)}
          rows={6}
          placeholder={field.placeholder ?? undefined}
          onChange={(event) =>
            setChunkingOptions((current) => ({
              ...current,
              separators: textareaToSeparators(event.target.value),
            }))
          }
        />
      );
    }

    return (
      <InputNumber
        className="chunking-number-input"
        size="large"
        min={field.min_value ?? undefined}
        max={field.max_value ?? undefined}
        step={field.step ?? undefined}
        value={chunkingOptions[field.key as keyof ChunkingOptions] as number}
        onChange={(value) => updateChunkingNumericOption(field.key as keyof ChunkingOptions, value)}
      />
    );
  }

  function renderChunkingStep() {
    return (
      <section className="workspace-panel source-flow-panel">
        <button
          type="button"
          className="exit-flow-button"
          onClick={() => navigateTo("/detail/knowlege", library!.id)}
        >
          <span className="exit-flow-icon">
            <ArrowLeftOutlined />
          </span>
          <span>退出</span>
        </button>

        {renderFlowSteps(1)}

        <div className="chunking-layout">
          <div className="chunking-main-card">
            <div className="chunking-section-head">
              <Title level={4} className="chunking-section-title">
                数据处理方式
              </Title>
              <Text className="chunking-section-desc">
                为当前 {sourceFiles.length} 个文件选择文本分块策略，后续检索效果会直接受这里的切分方式影响。
              </Text>
            </div>

            {chunkingError ? (
              <Alert type="error" showIcon message="分块策略加载失败" description={chunkingError} />
            ) : null}

            <div className="chunking-strategy-grid">
              {chunkingStrategies.map((strategy) => {
                const selected = strategy.key === chunkingOptions.strategy;
                return (
                  <button
                    key={strategy.key}
                    type="button"
                    className={selected ? "chunking-strategy-card active" : "chunking-strategy-card"}
                    onClick={() => updateChunkingStrategy(strategy.key)}
                  >
                    <span className="chunking-strategy-title">{strategy.label}</span>
                    <span className="chunking-strategy-desc">{strategy.description}</span>
                    <span className="chunking-strategy-meta">
                      适用：{strategy.recommended_for.join(" / ")}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="chunking-form-card">
              <div className="chunking-form-head">
                <Title level={5} className="chunking-form-title">
                  参数配置
                </Title>
                <Text className="chunking-form-subtitle">
                  {activeChunkingStrategy?.parameter_hints.join(" ")}
                </Text>
              </div>

              <div className="chunking-fields">
                {activeChunkingStrategy?.fields.map((field) => (
                  <div className="chunking-field-row" key={field.key}>
                    <div className="chunking-field-copy">
                      <Text className="chunking-field-label">{field.label}</Text>
                      <Text className="chunking-field-help">{field.help_text}</Text>
                    </div>
                    <div className="chunking-field-control">{renderChunkingField(field)}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <aside className="chunking-side-card">
            <Title level={5} className="chunking-side-title">
              当前配置摘要
            </Title>
            <div className="chunking-summary-list">
              <div className="chunking-summary-item">
                <Text className="chunking-summary-key">分块方式</Text>
                <Text className="chunking-summary-value">{activeChunkingStrategy?.label ?? "-"}</Text>
              </div>
              <div className="chunking-summary-item">
                <Text className="chunking-summary-key">最大长度</Text>
                <Text className="chunking-summary-value">{chunkingOptions.max_chunk_size}</Text>
              </div>
              <div className="chunking-summary-item">
                <Text className="chunking-summary-key">块间重叠</Text>
                <Text className="chunking-summary-value">{chunkingOptions.chunk_overlap}</Text>
              </div>
              <div className="chunking-summary-item">
                <Text className="chunking-summary-key">最小长度</Text>
                <Text className="chunking-summary-value">{chunkingOptions.min_chunk_length}</Text>
              </div>
              <div className="chunking-summary-item">
                <Text className="chunking-summary-key">句子窗口</Text>
                <Text className="chunking-summary-value">{chunkingOptions.sentence_window_size}</Text>
              </div>
            </div>
          </aside>
        </div>

        <div className="source-flow-footer source-flow-footer-between">
          <Button size="large" onClick={() => setSourceFlowStep(0)}>
            上一步
          </Button>
          <Button
            className="primary-cta source-next-button"
            type="primary"
            size="large"
            disabled={chunkingLoading}
            onClick={() => setSourceFlowStep(2)}
          >
            下一步
          </Button>
        </div>
      </section>
    );
  }

  function renderConfirmStep() {
    return (
      <section className="workspace-panel source-flow-panel">
        <button
          type="button"
          className="exit-flow-button"
          onClick={() => navigateTo("/detail/knowlege", library!.id)}
        >
          <span className="exit-flow-icon">
            <ArrowLeftOutlined />
          </span>
          <span>退出</span>
        </button>

        {renderFlowSteps(2)}

        <div className="confirm-upload-layout">
          <div className="confirm-upload-card">
            <Title level={4} className="chunking-section-title">
              确认上传内容
            </Title>
            <div className="confirm-upload-files">
              {sourceFiles.map((item) => (
                <div className="confirm-upload-row" key={item.id}>
                  <div className="upload-name-cell">
                    {getFileTypeIcon(item.name)}
                    <span>{item.name}</span>
                  </div>
                  <Text className="confirm-upload-size">{formatFileSize(item.size)}</Text>
                </div>
              ))}
            </div>
          </div>

          <aside className="chunking-side-card">
            <Title level={5} className="chunking-side-title">
              导入设置
            </Title>
            <div className="chunking-summary-list">
              <div className="chunking-summary-item">
                <Text className="chunking-summary-key">文件数量</Text>
                <Text className="chunking-summary-value">{sourceFiles.length}</Text>
              </div>
              <div className="chunking-summary-item">
                <Text className="chunking-summary-key">分块方式</Text>
                <Text className="chunking-summary-value">{activeChunkingStrategy?.label ?? "-"}</Text>
              </div>
              <div className="chunking-summary-item">
                <Text className="chunking-summary-key">最大长度</Text>
                <Text className="chunking-summary-value">{chunkingOptions.max_chunk_size}</Text>
              </div>
              <div className="chunking-summary-item">
                <Text className="chunking-summary-key">当前支持</Text>
                <Text className="chunking-summary-value">PDF / TXT / MD</Text>
              </div>
            </div>
          </aside>
        </div>

        <div className="source-flow-footer source-flow-footer-between">
          <Button size="large" onClick={() => setSourceFlowStep(1)} disabled={sourceImportSubmitting}>
            上一步
          </Button>
          <Button
            className="primary-cta source-next-button"
            type="primary"
            size="large"
            loading={sourceImportSubmitting}
            onClick={() => void handleSubmitSourceImport()}
          >
            开始上传
          </Button>
        </div>
      </section>
    );
  }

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
          ) : props.label === "source" ? (
            sourceFlowStep === 0 ? (
              <section className="workspace-panel source-flow-panel">
                <button
                  type="button"
                  className="exit-flow-button"
                  onClick={() => navigateTo("/detail/knowlege", library.id)}
                >
                  <span className="exit-flow-icon">
                    <ArrowLeftOutlined />
                  </span>
                  <span>退出</span>
                </button>

                {renderFlowSteps(0)}

                <button
                  type="button"
                  className={isDragActive ? "upload-dropzone active" : "upload-dropzone"}
                  onClick={() => sourceFlowInputRef.current?.click()}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setIsDragActive(true);
                  }}
                  onDragLeave={(event) => {
                    event.preventDefault();
                    setIsDragActive(false);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    setIsDragActive(false);
                    if (event.dataTransfer.files?.length) {
                      handleSourceFlowFiles(event.dataTransfer.files);
                    }
                  }}
                >
                  <span className="upload-dropzone-icon">
                    <CloudUploadOutlined />
                  </span>
                  <span className="upload-dropzone-title">点击或拖动文件到此处上传</span>
                  <span className="upload-dropzone-note">
                    文件格式：支持 txt/docx/csv/xlsx/pdf/md/html/pptx 8 种常用文档格式
                  </span>
                  <span className="upload-dropzone-note">
                    上传规则：单次最多上传 5 个文件，单个文件上限 50MB
                  </span>
                </button>

                <div className="upload-table-shell">
                  <div className="upload-table-header">
                    <span>文件名</span>
                    <span>文件上传进度</span>
                    <span>文件大小</span>
                    <span>操作</span>
                  </div>

                  <div className="upload-table-body">
                    {sourceFiles.length === 0 ? (
                      <div className="upload-empty">
                        <Text type="secondary">请选择本地文件开始上传</Text>
                      </div>
                    ) : (
                      sourceFiles.map((file) => (
                        <div className="upload-row" key={file.id}>
                          <div className="upload-name-cell">
                            {getFileTypeIcon(file.name)}
                            <span>{file.name}</span>
                          </div>
                          <div className="upload-progress-cell">
                            <Progress percent={file.progress} showInfo={false} strokeColor="#22c55e" />
                            <span className="upload-progress-text">{file.progress}%</span>
                          </div>
                          <div className="upload-size-cell">{formatFileSize(file.size)}</div>
                          <div className="upload-action-cell">
                            <Button
                              type="text"
                              danger
                              icon={<DeleteOutlined />}
                              onClick={() =>
                                setSourceFiles((current) => current.filter((item) => item.id !== file.id))
                              }
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="source-flow-footer">
                  <Button
                    className="primary-cta source-next-button"
                    type="primary"
                    size="large"
                    disabled={sourceFiles.length === 0 || sourceFiles.some((item) => item.progress < 100)}
                    onClick={() => setSourceFlowStep(1)}
                  >
                    共{sourceFiles.length}个文件 下一步
                  </Button>
                </div>

                <input
                  ref={sourceFlowInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.txt,.docx,.csv,.xlsx,.md,.html,.pptx"
                  className="hidden-input"
                  onChange={(event) => {
                    const files = event.target.files ? Array.from(event.target.files) : [];
                    event.target.value = "";
                    if (files.length > 0) {
                      const dataTransfer = new DataTransfer();
                      files.forEach((file) => dataTransfer.items.add(file));
                      handleSourceFlowFiles(dataTransfer.files);
                    }
                  }}
                />
              </section>
            ) : (
              sourceFlowStep === 1 ? renderChunkingStep() : renderConfirmStep()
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
                    <Button
                      className="primary-cta list-create-button"
                      type="primary"
                      onClick={() => {
                        setSelectedImportSource("local");
                        setSourceModalOpen(true);
                      }}
                    >
                      新建/导入
                    </Button>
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
                  ref={localFileInputRef}
                  type="file"
                  accept=".pdf,.txt,.docx,.md,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="hidden-input"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) {
                      void handleLocalFileSelection(file);
                    }
                  }}
                />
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
                  open={sourceModalOpen}
                  onCancel={() => setSourceModalOpen(false)}
                  footer={null}
                  centered
                  destroyOnHidden
                  className="create-library-modal source-select-modal"
                  closeIcon={<span className="modal-close">×</span>}
                >
                  <div className="source-modal-topbar">
                    <Title level={4} className="modal-title">
                      选择来源
                    </Title>
                  </div>

                  <div className="source-options-wrap">
                    <button
                      type="button"
                      className={
                        selectedImportSource === "local"
                          ? "source-option-card active"
                          : "source-option-card"
                      }
                      onClick={() => setSelectedImportSource("local")}
                    >
                      <span className="source-option-radio">
                        {selectedImportSource === "local" ? (
                          <span className="source-option-radio-dot" />
                        ) : null}
                      </span>
                      <span className="source-option-copy">
                        <span className="source-option-title">本地文件</span>
                        <span className="source-option-desc">
                          上传PDF、TXT、DOCX等格式的文件。
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      className={
                        selectedImportSource === "custom"
                          ? "source-option-card active"
                          : "source-option-card"
                      }
                      onClick={() => setSelectedImportSource("custom")}
                    >
                      <span className="source-option-radio">
                        {selectedImportSource === "custom" ? (
                          <span className="source-option-radio-dot" />
                        ) : null}
                      </span>
                      <span className="source-option-copy">
                        <span className="source-option-title">自定义文本</span>
                        <span className="source-option-desc">
                          手动输入一段文本作为数据集。
                        </span>
                      </span>
                    </button>
                  </div>

                  <div className="modal-actions">
                    <Button
                      className="primary-cta modal-confirm"
                      type="primary"
                      size="large"
                      onClick={handleConfirmImportSource}
                    >
                      确认
                    </Button>
                  </div>
                </Modal>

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
                    options={EMBEDDING_MODEL_OPTIONS}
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
    return <DetailPage datasetId={route.datasetId} label={route.label} />;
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
