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
  Popover,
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
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

const { Header, Content, Sider } = Layout;
const { Title, Paragraph, Text } = Typography;
const { TextArea } = Input;

type PagePath = "/" | "/index" | "/list/app" | "/list/knowlege" | "/detail/knowlege" | "/list/chat";
type NavKey = "chat" | "apps" | "knowledge";
type SourceFormat = "manual" | "markdown" | "pdf";
type ChunkLabel = "source" | "note";
type DocumentStatus = "processing" | "completed" | "failed";
type ChunkingStrategy = "fixed_size" | "recursive" | "semantic";

type RouteState =
  | { path: "/" }
  | { path: "/index" }
  | { path: "/list/app" }
  | { path: "/list/chat"; appId: number | null; conversationId: number | null }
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

type ApplicationStatus = "draft" | "enabled" | "disabled";

type ApplicationSummary = {
  id: number;
  name: string;
  description: string;
  status: ApplicationStatus;
  chat_provider: string;
  chat_model: string;
  retrieval_enabled: boolean;
  library_count: number;
  conversation_count: number;
  created_at: string;
  updated_at: string;
};

type ChatModelOption = {
  provider: string;
  label: string;
  models: string[];
};

type ConversationSummary = {
  id: number;
  app_id: number;
  title: string;
  chat_provider: string;
  chat_model: string;
  message_count: number;
  created_at: string;
  updated_at: string;
};

type MessageRole = "system" | "user" | "assistant";

type MessageRecord = {
  id: number;
  conversation_id: number;
  role: MessageRole;
  content: string;
  created_at: string;
};

type CitationChunk = {
  chunk_id: number;
  library_id: number;
  library_name: string;
  document_id: number;
  document_title: string;
  page_number?: number | null;
  chunk_index: number;
  content: string;
  score: number;
};

type ConversationDetail = ConversationSummary & {
  app_name_snapshot: string;
  opening_message_snapshot: string;
  system_prompt_snapshot: string;
  temperature: number;
  max_tokens: number;
  retrieval_enabled: boolean;
  allow_note_chunks: boolean;
  top_k: number;
  require_citations: boolean;
  fallback_to_general: boolean;
  libraries: LibrarySummary[];
  messages: MessageRecord[];
};

type ChatReplyResult = {
  user_message: MessageRecord;
  assistant_message: MessageRecord;
  citations: CitationChunk[];
};

type CreateLibraryValues = {
  name: string;
  index_model: string;
  description: string;
};

type CreateApplicationValues = {
  name: string;
  description: string;
  opening_message: string;
  system_prompt: string;
  chat_provider: string;
  chat_model: string;
  api_key?: string;
  temperature: number;
  max_tokens: number;
  status: ApplicationStatus;
  retrieval_enabled: boolean;
  allow_note_chunks: boolean;
  top_k: number;
  require_citations: boolean;
  fallback_to_general: boolean;
  library_ids: number[];
  clear_api_key?: boolean;
};

type ModelConnectionTestResult = {
  ok: boolean;
  provider: string;
  model: string;
  message: string;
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
  if (url.pathname === "/list/chat") {
    const appIdParam = url.searchParams.get("appId");
    const conversationIdParam = url.searchParams.get("conversationId");
    const appId = appIdParam ? Number(appIdParam) : NaN;
    const conversationId = conversationIdParam ? Number(conversationIdParam) : NaN;
    return {
      path: "/list/chat",
      appId: Number.isFinite(appId) ? appId : null,
      conversationId: Number.isFinite(conversationId) ? conversationId : null,
    };
  }
  if (url.pathname === "/detail/knowlege") {
    const datasetIdParam = url.searchParams.get("datasetId");
    const datasetId = datasetIdParam ? Number(datasetIdParam) : NaN;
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
  let url: string = path;
  if (path === "/detail/knowlege" && datasetId) {
    url = `/detail/knowlege?datasetId=${datasetId}${label ? `&label=${label}` : ""}`;
  }
  window.history.pushState({}, "", url);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function navigateToChat(appId: number, conversationId?: number) {
  const url = `/list/chat?appId=${appId}${conversationId ? `&conversationId=${conversationId}` : ""}`;
  window.history.pushState({}, "", url);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function navKeyToRoute(key: NavKey): "/list/app" | "/list/knowlege" | "/list/chat" {
  if (key === "chat") {
    return "/list/chat";
  }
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

function normalizeAssistantMarkdown(content: string): string {
  return content
    .replace(/\\\[((?:.|\n|\r)*?)\\\]/g, (_, expr: string) => `\n$$\n${expr.trim()}\n$$\n`)
    .replace(/\\\(((?:.|\n|\r)*?)\\\)/g, (_, expr: string) => `$${expr.trim()}$`)
    .replace(/\[(\d+)\]/g, (_match: string, index: string) => `[[${index}]](cite:${index})`);
}

function renderAssistantMessageWithCitations(content: string, citations: CitationChunk[]) {
  const normalizedContent = normalizeAssistantMarkdown(content);

  return (
    <div className="chat-markdown-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          p: ({ children }) => <p className="chat-message-content">{children}</p>,
          ul: ({ children }) => <ul className="chat-markdown-list">{children}</ul>,
          ol: ({ children }) => <ol className="chat-markdown-list">{children}</ol>,
          li: ({ children }) => <li>{children}</li>,
          code: ({ className, children }) => {
            const isBlock = Boolean(className);
            if (isBlock) {
              return (
                <code className={className}>
                  {children}
                </code>
              );
            }
            return <code className="chat-inline-code">{children}</code>;
          },
          pre: ({ children }) => <pre className="chat-code-block">{children}</pre>,
          a: ({ href, children }) => (
            href?.startsWith("cite:") ? (() => {
              const citationIndex = Number(href.replace("cite:", "")) - 1;
              const citation = citations[citationIndex];
              if (!citation) {
                return <span>{children}</span>;
              }
              const popoverContent = (
                <div className="citation-popover">
                  <Text className="citation-popover-title">
                    {citation.library_name} / {citation.document_title}
                    {citation.page_number ? ` / 第 ${citation.page_number} 页` : ""}
                  </Text>
                  <div className="citation-popover-body">{citation.content}</div>
                </div>
              );

              return (
                <Popover
                  content={popoverContent}
                  trigger="click"
                  overlayClassName="citation-popover-overlay"
                  placement="top"
                >
                  <button type="button" className="inline-citation-button">
                    {children}
                  </button>
                </Popover>
              );
            })() : (
              <a href={href} target="_blank" rel="noreferrer" className="chat-markdown-link">
                {children}
              </a>
            )
          ),
        }}
      >
        {normalizedContent}
      </ReactMarkdown>
    </div>
  );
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

function ApplicationCreateModal(props: {
  open: boolean;
  initialValues?: CreateApplicationValues;
  currentApiKeyMasked?: string | null;
  hasApiKey?: boolean;
  editingAppId?: number | null;
  title: string;
  confirmText: string;
  loading: boolean;
  testingConnection: boolean;
  libraries: LibrarySummary[];
  modelOptions: ChatModelOption[];
  onCancel: () => void;
  onTestConnection: (values: CreateApplicationValues) => Promise<void>;
  onSubmit: (values: CreateApplicationValues) => Promise<void>;
}) {
  const [form] = Form.useForm<CreateApplicationValues>();
  const provider = Form.useWatch("chat_provider", form) ?? "openai";
  const activeProvider = props.modelOptions.find((item) => item.provider === provider) ?? props.modelOptions[0];

  useEffect(() => {
    if (!props.open) {
      return;
    }

    const nextValues =
      props.initialValues ?? {
        name: "",
        description: "",
        opening_message: "",
        system_prompt: "",
        chat_provider: "openai",
        chat_model: "gpt-4o-mini",
        api_key: "",
        temperature: 0.2,
        max_tokens: 4000,
        status: "draft" as ApplicationStatus,
        retrieval_enabled: true,
        allow_note_chunks: false,
        top_k: 6,
        require_citations: true,
        fallback_to_general: false,
        library_ids: [],
        clear_api_key: false,
      };

    form.setFieldsValue(nextValues);
  }, [props.open, props.initialValues, form]);

  useEffect(() => {
    if (!activeProvider) {
      return;
    }
    const currentModel = form.getFieldValue("chat_model");
    if (!activeProvider.models.includes(currentModel)) {
      form.setFieldValue("chat_model", activeProvider.models[0]);
    }
  }, [activeProvider, form]);

  return (
    <Modal
      open={props.open}
      onCancel={props.onCancel}
      footer={null}
      centered
      width={760}
      destroyOnHidden
      className="create-library-modal app-create-modal"
    >
      <div className="modal-header">
        <Title level={4} className="modal-title">
          {props.title}
        </Title>
      </div>

      <Form form={form} layout="vertical" onFinish={(values) => void props.onSubmit(values)}>
        <div className="app-form-grid">
          <Form.Item label="应用名称" name="name" rules={[{ required: true, message: "请输入应用名称" }]}>
            <Input size="large" placeholder="例如：文献综述助手" />
          </Form.Item>
          <Form.Item label="状态" name="status" rules={[{ required: true, message: "请选择状态" }]}>
            <Select
              size="large"
              options={[
                { value: "draft", label: "草稿" },
                { value: "enabled", label: "启用" },
                { value: "disabled", label: "停用" },
              ]}
            />
          </Form.Item>
        </div>

        <Form.Item label="应用描述" name="description">
          <Input size="large" placeholder="说明这个应用适合解决什么问题" />
        </Form.Item>

        <Form.Item label="对话开场白" name="opening_message">
          <TextArea rows={3} placeholder="你好，我可以基于你的知识库帮助你速读论文并输出引用依据。" />
        </Form.Item>

        <Form.Item label="系统提示词" name="system_prompt">
          <TextArea rows={5} placeholder="定义应用的行为边界、语气和回答要求。" />
        </Form.Item>

        <div className="app-form-grid app-form-grid-three">
          <Form.Item label="模型提供商" name="chat_provider" rules={[{ required: true, message: "请选择模型提供商" }]}>
            <Select
              size="large"
              options={props.modelOptions.map((item) => ({ value: item.provider, label: item.label }))}
            />
          </Form.Item>
          <Form.Item label="聊天模型" name="chat_model" rules={[{ required: true, message: "请选择聊天模型" }]}>
            <Select
              size="large"
              options={(activeProvider?.models ?? []).map((item) => ({ value: item, label: item }))}
            />
          </Form.Item>
          <div className="app-api-key-block">
            <Form.Item label="API Key" name="api_key">
              <Input
                size="large"
                placeholder="可选：输入当前提供商的 API Key"
                onFocus={() => {
                  if (!props.currentApiKeyMasked) {
                    return;
                  }
                  if (form.getFieldValue("api_key") === props.currentApiKeyMasked) {
                    form.setFieldValue("api_key", "");
                  }
                }}
              />
            </Form.Item>
            <Button
              className="app-test-button"
              onClick={() => {
                void form
                  .validateFields(["chat_provider", "chat_model", "api_key"])
                  .then((values) => props.onTestConnection(values as CreateApplicationValues));
              }}
              loading={props.testingConnection}
            >
              测试连接
            </Button>
          </div>
        </div>

        <div className="app-form-grid app-form-grid-three">
          <Form.Item label="Temperature" name="temperature">
            <InputNumber className="app-number-input" size="large" min={0} max={2} step={0.1} />
          </Form.Item>
          <Form.Item label="Max Tokens" name="max_tokens">
            <InputNumber className="app-number-input" size="large" min={256} max={32768} step={256} />
          </Form.Item>
          <Form.Item label="Top K" name="top_k">
            <InputNumber className="app-number-input" size="large" min={1} max={50} step={1} />
          </Form.Item>
        </div>

        <Form.Item label="关联知识库" name="library_ids">
          <Select
            mode="multiple"
            size="large"
            placeholder="选择应用可检索的知识库"
            options={props.libraries.map((item) => ({ value: item.id, label: item.name }))}
          />
        </Form.Item>

        <div className="app-switch-grid">
          <Form.Item label="启用知识库检索" name="retrieval_enabled" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item label="允许检索 Note" name="allow_note_chunks" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item label="要求附引用" name="require_citations" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item label="无命中时允许泛化回答" name="fallback_to_general" valuePropName="checked">
            <Switch />
          </Form.Item>
        </div>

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
  const [applications, setApplications] = useState<ApplicationSummary[]>([]);
  const [loadingApplications, setLoadingApplications] = useState(false);
  const [applicationsError, setApplicationsError] = useState<string | null>(null);
  const [appModalOpen, setAppModalOpen] = useState(false);
  const [editingApplication, setEditingApplication] = useState<ApplicationSummary | null>(null);
  const [editingApplicationValues, setEditingApplicationValues] = useState<CreateApplicationValues | undefined>(undefined);
  const [editingApplicationApiKeyMasked, setEditingApplicationApiKeyMasked] = useState<string | null>(null);
  const [editingApplicationHasApiKey, setEditingApplicationHasApiKey] = useState(false);
  const [appSubmitting, setAppSubmitting] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [modelOptions, setModelOptions] = useState<ChatModelOption[]>([]);
  const [libraries, setLibraries] = useState<LibrarySummary[]>([]);
  const [loadingLibraries, setLoadingLibraries] = useState(false);
  const [librariesError, setLibrariesError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingLibrary, setEditingLibrary] = useState<LibrarySummary | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function loadApplications() {
    setLoadingApplications(true);
    setApplicationsError(null);
    try {
      const items = await apiRequest<ApplicationSummary[]>("/api/apps");
      setApplications(items);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "加载应用失败";
      setApplicationsError(errorMessage);
      message.error(errorMessage);
    } finally {
      setLoadingApplications(false);
    }
  }

  async function loadAppOptions() {
    try {
      const items = await apiRequest<ChatModelOption[]>("/api/apps/options/models");
      setModelOptions(items);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "加载模型配置失败");
    }
  }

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
    if (props.activeNav === "apps") {
      void loadApplications();
      void loadLibraries();
      void loadAppOptions();
    }
    if (props.activeNav === "knowledge") {
      void loadLibraries();
    }
  }, [props.activeNav]);

  async function loadApplicationDetail(appId: number) {
    return apiRequest<
      CreateApplicationValues & {
        api_key_masked?: string | null;
        has_api_key?: boolean;
        libraries: LibrarySummary[];
      }
    >(`/api/apps/${appId}`);
  }

  async function handleSubmitApplication(values: CreateApplicationValues) {
    setAppSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        ...values,
      };

      if (editingApplication) {
        if (!values.api_key || values.api_key === editingApplicationApiKeyMasked) {
          delete payload.api_key;
        }
      }

      if (editingApplication) {
        await apiRequest(`/api/apps/${editingApplication.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        message.success("应用已更新");
      } else {
        await apiRequest("/api/apps", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        message.success("应用创建成功");
      }
      setAppModalOpen(false);
      setEditingApplication(null);
      setEditingApplicationValues(undefined);
      setEditingApplicationApiKeyMasked(null);
      setEditingApplicationHasApiKey(false);
      await loadApplications();
    } catch (error) {
      message.error(error instanceof Error ? error.message : "应用保存失败");
    } finally {
      setAppSubmitting(false);
    }
  }

  async function handleTestApplicationConnection(values: CreateApplicationValues) {
    setTestingConnection(true);
    try {
      const apiKeyValue =
        values.api_key && values.api_key !== editingApplicationApiKeyMasked ? values.api_key : undefined;
      const result = await apiRequest<ModelConnectionTestResult>("/api/apps/test-connection", {
        method: "POST",
        body: JSON.stringify({
          chat_provider: values.chat_provider,
          chat_model: values.chat_model,
          api_key: apiKeyValue,
          app_id: editingApplication?.id ?? null,
        }),
      });
      message.success(result.message);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "模型连接测试失败");
    } finally {
      setTestingConnection(false);
    }
  }

  async function handleDeleteApplication(appId: number) {
    try {
      await apiRequest<void>(`/api/apps/${appId}`, { method: "DELETE" });
      message.success("应用已删除");
      await loadApplications();
    } catch (error) {
      message.error(error instanceof Error ? error.message : "删除应用失败");
    }
  }

  async function handleChangeApplicationStatus(appId: number, status: ApplicationStatus) {
    try {
      await apiRequest(`/api/apps/${appId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      message.success(status === "enabled" ? "应用已启用" : status === "disabled" ? "应用已停用" : "应用已转为草稿");
      await loadApplications();
    } catch (error) {
      message.error(error instanceof Error ? error.message : "更新应用状态失败");
    }
  }

  async function handleDuplicateApplication(app: ApplicationSummary) {
    try {
      await apiRequest(`/api/apps/${app.id}/duplicate`, {
        method: "POST",
        body: JSON.stringify({ name: `${app.name}-副本` }),
      });
      message.success("应用副本已创建");
      await loadApplications();
    } catch (error) {
      message.error(error instanceof Error ? error.message : "复制应用失败");
    }
  }

  async function handleLaunchApplication(app: ApplicationSummary) {
    try {
      const conversation = await apiRequest<ConversationDetail>(`/api/apps/${app.id}/conversations`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      navigateToChat(app.id, conversation.id);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "创建会话失败");
    }
  }

  function openCreateAppModal() {
    setEditingApplication(null);
    setEditingApplicationValues(undefined);
    setEditingApplicationApiKeyMasked(null);
    setEditingApplicationHasApiKey(false);
    setAppModalOpen(true);
  }

  async function openEditApplicationModal(app: ApplicationSummary) {
    try {
      const detail = await loadApplicationDetail(app.id);
      setEditingApplicationValues({
        name: detail.name,
        description: detail.description,
        opening_message: detail.opening_message,
        system_prompt: detail.system_prompt,
        chat_provider: detail.chat_provider,
        chat_model: detail.chat_model,
        temperature: detail.temperature,
        max_tokens: detail.max_tokens,
        status: detail.status,
        retrieval_enabled: detail.retrieval_enabled,
        allow_note_chunks: detail.allow_note_chunks,
        top_k: detail.top_k,
        require_citations: detail.require_citations,
        fallback_to_general: detail.fallback_to_general,
        library_ids: detail.libraries.map((item) => item.id),
        clear_api_key: false,
        api_key: detail.api_key_masked ?? "",
      });
      setEditingApplicationApiKeyMasked(detail.api_key_masked ?? null);
      setEditingApplicationHasApiKey(Boolean(detail.has_api_key));
      setEditingApplication(app);
      setAppModalOpen(true);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "加载应用详情失败");
    }
  }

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
          <Button className="panel-action" icon={<PlusOutlined />} onClick={openCreateAppModal}>
            新建
          </Button>
        </div>

        {applicationsError ? (
          <Alert
            className="page-alert"
            type="error"
            showIcon
            message="应用加载失败"
            description={applicationsError}
          />
        ) : null}

        {applications.length === 0 && !loadingApplications ? (
          <div className="knowledge-empty">
            <Text className="empty-text">还没有应用，先创建一个你的专属科研助手吧！</Text>
          </div>
        ) : (
          <List
            className="apps-list"
            loading={loadingApplications}
            grid={{ gutter: 18, xs: 1, md: 2, xl: 2 }}
            dataSource={applications}
            renderItem={(item) => {
              const menuItems: MenuProps["items"] = [
                {
                  key: "edit",
                  icon: <EditOutlined />,
                  label: "编辑应用",
                  onClick: () => void openEditApplicationModal(item),
                },
                {
                  key: "duplicate",
                  icon: <AppstoreOutlined />,
                  label: "复制应用",
                  onClick: () => void handleDuplicateApplication(item),
                },
                {
                  key: "delete",
                  icon: <DeleteOutlined />,
                  danger: true,
                  label: "删除应用",
                  onClick: () => void handleDeleteApplication(item.id),
                },
              ];

              const nextStatus =
                item.status === "enabled" ? "disabled" : item.status === "disabled" ? "enabled" : "enabled";

              return (
                <List.Item>
                  <Card className="soft-card app-card">
                    <div className="app-card-head">
                      <div className="app-card-copy">
                        <Title level={4}>{item.name}</Title>
                        <Text className={`app-status-badge ${item.status}`}>{item.status === "enabled" ? "已启用" : item.status === "disabled" ? "已停用" : "草稿"}</Text>
                      </div>
                      <div className="card-more-wrap">
                        <Dropdown menu={{ items: menuItems }} trigger={["click"]}>
                          <Button type="text" className="more-button" icon={<MoreOutlined />} />
                        </Dropdown>
                      </div>
                    </div>

                    <Paragraph className="app-card-desc" ellipsis={{ rows: 2 }}>
                      {item.description || "这个应用还没有描述，可以用于定义回答风格、模型和知识库范围。"}
                    </Paragraph>

                    <div className="app-card-metadata">
                      <span className="stat-pill">{item.chat_provider}</span>
                      <span className="stat-pill">{item.chat_model}</span>
                    </div>

                    <div className="app-card-stats">
                      <Text type="secondary">{item.library_count} 个知识库</Text>
                      <Text type="secondary">{item.conversation_count} 个会话</Text>
                    </div>

                    <div className="app-card-footer">
                      <Button
                        className="app-secondary-button"
                        onClick={() => void handleChangeApplicationStatus(item.id, nextStatus)}
                      >
                        {item.status === "enabled" ? "停用" : "启用"}
                      </Button>
                      <Button
                        className="primary-cta app-launch-button"
                        type="primary"
                        onClick={() => void handleLaunchApplication(item)}
                      >
                        开始使用
                      </Button>
                    </div>
                  </Card>
                </List.Item>
              );
            }}
          />
        )}

        <ApplicationCreateModal
          open={appModalOpen}
          initialValues={editingApplicationValues}
          currentApiKeyMasked={editingApplicationApiKeyMasked}
          hasApiKey={editingApplicationHasApiKey}
          editingAppId={editingApplication?.id ?? null}
          title={editingApplication ? "编辑应用" : "创建一个应用"}
          confirmText={editingApplication ? "确认保存" : "确认创建"}
          loading={appSubmitting}
          testingConnection={testingConnection}
          libraries={libraries}
          modelOptions={modelOptions}
          onCancel={() => {
            setAppModalOpen(false);
            setEditingApplication(null);
            setEditingApplicationValues(undefined);
            setEditingApplicationApiKeyMasked(null);
            setEditingApplicationHasApiKey(false);
          }}
          onTestConnection={handleTestApplicationConnection}
          onSubmit={handleSubmitApplication}
        />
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
          <Empty description="请选择一个应用开始新的会话" />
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

function ChatPage(props: { appId: number | null; conversationId: number | null }) {
  const { message } = AntdApp.useApp();
  const [applications, setApplications] = useState<ApplicationSummary[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversation, setActiveConversation] = useState<ConversationDetail | null>(null);
  const [loadingApps, setLoadingApps] = useState(false);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [replying, setReplying] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [messageCitations, setMessageCitations] = useState<Record<number, CitationChunk[]>>({});

  const activeAppId =
    props.appId ??
    (applications.length > 0 ? applications.find((item) => item.status === "enabled")?.id ?? applications[0]?.id ?? null : null);

  async function loadApplications() {
    setLoadingApps(true);
    try {
      const items = await apiRequest<ApplicationSummary[]>("/api/apps");
      const enabledItems = items.filter((item) => item.status !== "disabled");
      setApplications(enabledItems);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "加载应用失败";
      setErrorText(errorMessage);
      message.error(errorMessage);
    } finally {
      setLoadingApps(false);
    }
  }

  async function loadConversations(appId: number) {
    setLoadingConversations(true);
    try {
      const items = await apiRequest<ConversationSummary[]>(`/api/apps/${appId}/conversations`);
      setConversations(items);
      return items;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "加载会话失败";
      setErrorText(errorMessage);
      message.error(errorMessage);
      return [];
    } finally {
      setLoadingConversations(false);
    }
  }

  async function loadConversation(conversationId: number) {
    setLoadingConversation(true);
    try {
      const detail = await apiRequest<ConversationDetail>(`/api/apps/conversations/${conversationId}`);
      setActiveConversation(detail);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "加载聊天详情失败";
      setErrorText(errorMessage);
      message.error(errorMessage);
    } finally {
      setLoadingConversation(false);
    }
  }

  useEffect(() => {
    void loadApplications();
  }, []);

  useEffect(() => {
    if (!activeAppId) {
      setConversations([]);
      setActiveConversation(null);
      return;
    }

    void (async () => {
      const items = await loadConversations(activeAppId);
      if (props.conversationId !== null) {
        if (!items.some((item) => item.id === props.conversationId)) {
          if (items.length > 0) {
            navigateToChat(activeAppId, items[0].id);
          } else {
            navigateToChat(activeAppId);
          }
          return;
        }
        await loadConversation(props.conversationId);
        return;
      }
      if (items.length > 0) {
        navigateToChat(activeAppId, items[0].id);
      } else {
        setActiveConversation(null);
      }
    })();
  }, [activeAppId, props.conversationId]);

  async function handleCreateConversation(appId: number) {
    try {
      const detail = await apiRequest<ConversationDetail>(`/api/apps/${appId}/conversations`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      await loadConversations(appId);
      navigateToChat(appId, detail.id);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "创建会话失败");
    }
  }

  async function handleDeleteConversation(conversationId: number) {
    if (!activeAppId) {
      return;
    }
    try {
      await apiRequest<void>(`/api/apps/conversations/${conversationId}`, { method: "DELETE" });
      const nextItems = await loadConversations(activeAppId);
      setMessageCitations((current) => {
        const next = { ...current };
        delete next[conversationId];
        return next;
      });
      if (nextItems.length > 0) {
        navigateToChat(activeAppId, nextItems[0].id);
      } else {
        navigateToChat(activeAppId);
      }
    } catch (error) {
      message.error(error instanceof Error ? error.message : "删除会话失败");
    }
  }

  async function handleSendMessage() {
    if (!activeConversation || !inputValue.trim() || replying) {
      return;
    }
    setReplying(true);
    try {
      const result = await apiRequest<ChatReplyResult>(`/api/apps/conversations/${activeConversation.id}/reply`, {
        method: "POST",
        body: JSON.stringify({ content: inputValue.trim() }),
      });
      setActiveConversation((current) =>
        current
          ? {
              ...current,
              messages: [...current.messages, result.user_message, result.assistant_message],
            }
          : current
      );
      if (result.citations.length > 0) {
        setMessageCitations((current) => ({
          ...current,
          [result.assistant_message.id]: result.citations,
        }));
      }
      setInputValue("");
      if (activeAppId) {
        await loadConversations(activeAppId);
      }
    } catch (error) {
      message.error(error instanceof Error ? error.message : "发送消息失败");
    } finally {
      setReplying(false);
    }
  }

  const activeApp = applications.find((item) => item.id === activeAppId) ?? null;

  return (
    <Layout className="workspace-shell">
      <WorkspaceNav
        activeNav="chat"
        onChange={(key) => {
          if (key === "chat") {
            if (activeAppId) {
              navigateToChat(activeAppId, props.conversationId ?? undefined);
            } else {
              navigateTo("/list/chat");
            }
            return;
          }
          navigateTo(navKeyToRoute(key));
        }}
      />
      <Layout className="workspace-main">
        <Content className="workspace-content">
          <div className="chat-layout">
            <aside className="workspace-panel chat-sidebar">
              <div className="chat-sidebar-head">
                <Title level={3} className="panel-title">
                  聊天
                </Title>
                {activeAppId ? (
                  <Button className="panel-action" icon={<PlusOutlined />} onClick={() => void handleCreateConversation(activeAppId)}>
                    新建会话
                  </Button>
                ) : null}
              </div>

              <div className="chat-app-strip">
                <Select
                  size="large"
                  value={activeAppId ?? undefined}
                  placeholder="选择应用"
                  loading={loadingApps}
                  onChange={(value) => navigateToChat(value)}
                  options={applications.map((item) => ({
                    value: item.id,
                    label: `${item.name}${item.status === "draft" ? " · 草稿" : ""}`,
                  }))}
                />
              </div>

              <div className="chat-conversation-list">
                {loadingConversations ? (
                  <div className="chat-list-loading">
                    <Spin />
                  </div>
                ) : conversations.length === 0 ? (
                  <div className="chat-list-empty">
                    <Text type="secondary">当前应用还没有会话</Text>
                  </div>
                ) : (
                  conversations.map((item) => {
                    const active = item.id === props.conversationId;
                    return (
                      <button
                        type="button"
                        key={item.id}
                        className={active ? "chat-conversation-card active" : "chat-conversation-card"}
                        onClick={() => activeAppId && navigateToChat(activeAppId, item.id)}
                      >
                        <span className="chat-conversation-title">{item.title}</span>
                        <span className="chat-conversation-meta">
                          {formatDate(item.updated_at)} · {item.message_count} 条消息
                        </span>
                        <span
                          className="chat-conversation-delete"
                          onClick={(event) => {
                            event.stopPropagation();
                            void handleDeleteConversation(item.id);
                          }}
                        >
                          <DeleteOutlined />
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            <section className="workspace-panel chat-main-panel">
              {errorText ? (
                <Alert className="page-alert" type="error" showIcon message="聊天页加载失败" description={errorText} />
              ) : null}

              {!activeApp ? (
                <div className="chat-placeholder">
                  <Empty description="请选择一个应用开始聊天" />
                </div>
              ) : loadingConversation ? (
                <div className="detail-loading">
                  <Spin size="large" />
                </div>
              ) : !activeConversation ? (
                <div className="chat-placeholder">
                  <Empty description="当前应用还没有会话，点击左侧“新建会话”开始" />
                </div>
              ) : (
                <div className="chat-thread-shell">
                  <div className="chat-thread-head">
                    <div>
                      <Title level={4} className="chat-thread-title">
                        {activeConversation.title}
                      </Title>
                      <Text className="chat-thread-subtitle">
                        {activeConversation.app_name_snapshot}
                        {activeConversation.libraries.length > 0
                          ? ` · 已关联 ${activeConversation.libraries.length} 个知识库`
                          : " · 未关联知识库"}
                      </Text>
                    </div>
                  </div>

                  <div className="chat-thread-messages">
                    {activeConversation.messages.map((item) => {
                      const citations = messageCitations[item.id] ?? [];
                      const isUser = item.role === "user";
                      return (
                        <div key={item.id} className={isUser ? "chat-message-row user" : "chat-message-row assistant"}>
                          <div className={isUser ? "chat-message-avatar user" : "chat-message-avatar assistant"}>
                            {isUser ? "你" : "AI"}
                          </div>
                          <div className="chat-message-stack">
                            <Text className="chat-message-role">{isUser ? "你" : "文献阅读助手"}</Text>
                            <div className={isUser ? "chat-message-bubble user" : "chat-message-bubble assistant"}>
                              {isUser ? (
                                <Paragraph className="chat-message-content">{item.content}</Paragraph>
                              ) : (
                                renderAssistantMessageWithCitations(item.content, citations)
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="chat-input-bar">
                    <TextArea
                      value={inputValue}
                      rows={4}
                      placeholder="输入你的问题，若应用绑定了知识库，回答会尽量给出对应依据。"
                      onChange={(event) => setInputValue(event.target.value)}
                      onPressEnter={(event) => {
                        if (!event.shiftKey) {
                          event.preventDefault();
                          void handleSendMessage();
                        }
                      }}
                    />
                    <div className="chat-input-actions">
                      <Text className="chat-input-hint">
                        Enter 发送，Shift + Enter 换行
                      </Text>
                      <Button
                        className="primary-cta"
                        type="primary"
                        loading={replying}
                        disabled={!inputValue.trim()}
                        onClick={() => void handleSendMessage()}
                      >
                        发送
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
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
  if (route.path === "/list/chat") {
    return <ChatPage appId={route.appId} conversationId={route.conversationId} />;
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
