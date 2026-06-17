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
  GlobalOutlined,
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
  Checkbox,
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
  Radio,
} from "antd";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import * as echarts from "echarts";

const { Header, Content, Sider } = Layout;
const { Title, Paragraph, Text } = Typography;
const { TextArea } = Input;

type PagePath = "/" | "/index" | "/list/app" | "/list/knowlege" | "/detail/knowlege" | "/list/chat" | "/graph/public";
type NavKey = "chat" | "apps" | "knowledge" | "graph";
type SourceFormat = "manual" | "markdown" | "pdf";
type ChunkLabel = "source" | "note";
type DocumentStatus = "processing" | "completed" | "failed";
type ChunkingStrategy = "fixed_size" | "recursive" | "semantic";

type RouteState =
  | { path: "/" }
  | { path: "/index" }
  | { path: "/login" }
  | { path: "/register" }
  | { path: "/list/app" }
  | { path: "/list/chat"; appId: number | null; conversationId: number | null }
  | { path: "/graph/public" }
  | { path: "/list/knowlege" }
  | {
      path: "/detail/knowlege";
      datasetId: number | null;
      label: string | null;
      documentId: number | null;
      highlightChunkId: number | null;
    };

type LibrarySummary = {
  id: number;
  name: string;
  description: string;
  index_model: string;
  is_public: boolean;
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

type ChunkRecord = {
  id: number;
  chunk_index: number;
  label: ChunkLabel;
  page_number?: number | null;
  content: string;
  created_at: string;
};

type DocumentDetail = DocumentSummary & {
  content: string;
  chunks: ChunkRecord[];
};

type ChunkUpdatePayload = {
  content: string;
};

type LibraryDetail = LibrarySummary & {
  documents: DocumentSummary[];
};

type GraphNode = {
  id: string;
  label: string;
  weight: number;
  document_count: number;
  library_count: number;
};

type GraphEdge = {
  source: string;
  target: string;
  weight: number;
};

type KnowledgeGraphSnapshot = {
  nodes: GraphNode[];
  edges: GraphEdge[];
};

type GraphTopicDocumentSummary = {
  document_id: number;
  library_id: number;
  library_name: string;
  title: string;
  chunk_count: number;
  matched_chunk_count: number;
  created_at: string;
  preview: string;
  duplicate_in_target: boolean;
};

type GraphTopicDocumentPackage = {
  topic_id: string;
  topic_label: string;
  document_count: number;
  total_chunk_count: number;
  duplicate_count: number;
  documents: GraphTopicDocumentSummary[];
};

type GraphCloneStrategy = "skip" | "duplicate";

type GraphTopicCloneResult = {
  topic_id: string;
  library_id: number;
  cloned_document_count: number;
  cloned_chunk_count: number;
  skipped_document_count: number;
  duplicate_document_count: number;
};

type GraphTopicClonePreview = {
  topic_id: string;
  library_id: number;
  selected_document_count: number;
  estimated_new_document_count: number;
  estimated_new_chunk_count: number;
  duplicate_document_count: number;
  skipped_document_count: number;
};

type GraphResearchDirection = {
  id: string;
  title: string;
  summary: string;
  topic_ids: string[];
  primary_topic_id: string;
  supporting_document_count: number;
  supporting_library_count: number;
  recommended_reason: string;
  package_document_count: number;
};

type GraphResearchDirectionList = {
  items: GraphResearchDirection[];
};

type GraphMetricItem = {
  label: string;
  value: number;
};

type PublicGraphAnalytics = {
  total_source_documents: number;
  total_source_chunks: number;
  active_library_count: number;
  topic_distribution: GraphMetricItem[];
  library_contributions: GraphMetricItem[];
};

type ApplicationStatus = "draft" | "enabled" | "disabled";

type ApplicationSummary = {
  id: number;
  name: string;
  description: string;
  status: ApplicationStatus;
  agent_mode: string;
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

type AgentModeOption = {
  key: string;
  label: string;
  description: string;
  suggested_opening_message: string;
  suggested_system_prompt: string;
  suggested_retrieval_enabled: boolean;
  suggested_top_k: number;
  suggested_require_citations: boolean;
};

type AgentPromptTemplate = {
  title: string;
  prompt: string;
};

type AgentOutputStructure = {
  title: string;
  sections: string[];
};

type ConversationSummary = {
  id: number;
  app_id: number;
  title: string;
  agent_mode: string;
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
  agent_mode_snapshot: string;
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
  trace_id?: number | null;
};

type ChatReplyRegenerateResult = {
  assistant_message: MessageRecord;
  citations: CitationChunk[];
  trace_id?: number | null;
};

type ChatTraceLibrary = {
  id: number;
  name: string;
  index_model: string;
};

type ChatTraceChunk = CitationChunk;

type ChatTraceDetail = {
  id: number;
  conversation_id: number;
  assistant_message_id: number;
  user_message_id?: number | null;
  provider: string;
  model: string;
  temperature: number;
  max_tokens: number;
  retrieval_enabled: boolean;
  allow_note_chunks: boolean;
  top_k: number;
  require_citations: boolean;
  fallback_to_general: boolean;
  fallback_used: boolean;
  response_time_ms: number;
  user_input: string;
  system_prompt_snapshot: string;
  llm_messages: Array<{ role: string; content: string }>;
  libraries: ChatTraceLibrary[];
  citations: ChatTraceChunk[];
  created_at: string;
};

type CreateLibraryValues = {
  name: string;
  index_model: string;
  description: string;
  is_public: boolean;
};

type CreateApplicationValues = {
  name: string;
  description: string;
  agent_mode: string;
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

type NoteDraft = {
  title: string;
  content: string;
  libraryId: number | null;
  messageId: number;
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

type UserProfile = {
  id: number;
  username: string;
  created_at: string;
};

type AuthToken = {
  access_token: string;
  token_type: string;
  user: UserProfile;
};

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";
const PAGE_SIZE = 8;
const AUTH_TOKEN_KEY = "iris_auth_token";
const EMBEDDING_MODEL_OPTIONS = [{ value: "bge-m3", label: "bge-m3" }];
const DEFAULT_CHUNKING_OPTIONS: ChunkingOptions = {
  strategy: "recursive",
  max_chunk_size: 1200,
  chunk_overlap: 120,
  min_chunk_length: 200,
  separators: ["\n\n", "\n", "。", "！", "？", ". ", " "],
  sentence_window_size: 6,
};

const AGENT_PROMPT_TEMPLATES: Record<string, AgentPromptTemplate[]> = {
  general: [
    { title: "总结重点", prompt: "请结合当前知识库，概括这个主题的核心问题、代表方法和关键结论，并给出引用依据。" },
    { title: "解释概念", prompt: "请用适合科研初学者的方式解释这个概念，并说明它与相邻方向的关系。" },
  ],
  paper_reading: [
    { title: "拆解创新点", prompt: "请从研究问题、核心方法、创新点、实验结论、局限性五个方面速读这篇论文，并给出引用依据。" },
    { title: "辅助精读", prompt: "请帮助我理解这篇论文的技术路线，重点解释方法流程和最关键的实验结果。" },
    { title: "答辩准备", prompt: "如果我要汇报这篇论文，请帮我整理成 5 个最值得讲的点，并说明每一点对应的证据。" },
  ],
  literature_review: [
    { title: "按时间线综述", prompt: "请围绕这个主题按时间线梳理研究演进过程，并给出每个阶段的代表工作和引用。" },
    { title: "按方法分类", prompt: "请按方法类别组织相关工作，对比不同流派的优缺点和适用场景，并给出引用。" },
    { title: "挖掘研究空白", prompt: "请根据当前知识库总结这个方向仍未解决的问题，并给出可能的研究切入点和依据。" },
  ],
  format_rewrite: [
    { title: "学术润色", prompt: "请将我接下来提供的内容改写成更规范、更简洁的学术表达，保持原意准确。" },
    { title: "压缩摘要", prompt: "请将下面内容压缩成一段摘要，要求语言精炼、逻辑完整、适合论文摘要风格。" },
    { title: "答辩表达", prompt: "请把下面这段内容改写成适合口头答辩陈述的表达，保持专业但更易讲述。" },
  ],
};

const AGENT_OUTPUT_STRUCTURES: Record<string, AgentOutputStructure> = {
  general: {
    title: "通用回答结构",
    sections: ["直接回答", "关键解释", "必要时补充依据"],
  },
  paper_reading: {
    title: "速读论文输出结构",
    sections: ["研究问题", "核心方法", "创新点", "实验结论", "局限性"],
  },
  literature_review: {
    title: "综述输出结构",
    sections: ["研究脉络", "代表工作", "方法差异", "当前空白", "可行切入点"],
  },
  format_rewrite: {
    title: "改写输出结构",
    sections: ["改写结果", "修改说明"],
  },
};

const navItems: Array<{ key: NavKey; label: string; icon: ReactNode }> = [
  { key: "chat", label: "聊天", icon: <MessageOutlined /> },
  { key: "apps", label: "应用", icon: <AppstoreOutlined /> },
  { key: "knowledge", label: "知识库", icon: <BookOutlined /> },
  { key: "graph", label: "图谱", icon: <GlobalOutlined /> },
];

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const token = window.localStorage.getItem(AUTH_TOKEN_KEY);
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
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
  if (url.pathname === "/login") {
    return { path: "/login" };
  }
  if (url.pathname === "/register") {
    return { path: "/register" };
  }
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
    const documentIdParam = url.searchParams.get("documentId");
    const highlightChunkIdParam = url.searchParams.get("highlightChunkId");
    const datasetId = datasetIdParam ? Number(datasetIdParam) : NaN;
    const documentId = documentIdParam ? Number(documentIdParam) : NaN;
    const highlightChunkId = highlightChunkIdParam ? Number(highlightChunkIdParam) : NaN;
    const label = url.searchParams.get("label");
    return {
      path: "/detail/knowlege",
      datasetId: Number.isFinite(datasetId) ? datasetId : null,
      label,
      documentId: Number.isFinite(documentId) ? documentId : null,
      highlightChunkId: Number.isFinite(highlightChunkId) ? highlightChunkId : null,
    };
  }
  if (url.pathname === "/list/app") {
    return { path: "/list/app" };
  }
  if (url.pathname === "/graph/public") {
    return { path: "/graph/public" };
  }
  if (url.pathname === "/list/knowlege") {
    return { path: "/list/knowlege" };
  }
  if (url.pathname === "/index") {
    return { path: "/index" };
  }
  return { path: "/" };
}

function navigateTo(
  path: PagePath,
  datasetId?: number,
  label?: string | null,
  options?: { documentId?: number; highlightChunkId?: number },
) {
  let url: string = path;
  if (path === "/detail/knowlege" && datasetId) {
    const params = new URLSearchParams();
    params.set("datasetId", String(datasetId));
    if (label) {
      params.set("label", label);
    }
    if (options?.documentId) {
      params.set("documentId", String(options.documentId));
    }
    if (options?.highlightChunkId) {
      params.set("highlightChunkId", String(options.highlightChunkId));
    }
    url = `/detail/knowlege?${params.toString()}`;
  }
  window.history.pushState({}, "", url);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function navigateToSimple(path: "/" | "/index" | "/login" | "/register" | "/list/app" | "/list/knowlege" | "/list/chat" | "/graph/public") {
  window.history.pushState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function navigateToChat(appId: number, conversationId?: number) {
  const url = `/list/chat?appId=${appId}${conversationId ? `&conversationId=${conversationId}` : ""}`;
  window.history.pushState({}, "", url);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function navKeyToRoute(key: NavKey): "/list/app" | "/list/knowlege" | "/list/chat" | "/graph/public" {
  if (key === "chat") {
    return "/list/chat";
  }
  if (key === "graph") {
    return "/graph/public";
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

function renderAssistantMessageWithCitations(
  content: string,
  citations: CitationChunk[],
  options?: {
    onEditCitation?: (citation: CitationChunk) => void;
    onDeleteCitation?: (citation: CitationChunk) => void;
  },
) {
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
                  <div className="citation-popover-actions">
                    <Button
                      type="link"
                      className="citation-jump-button"
                      onClick={() =>
                        navigateTo("/detail/knowlege", citation.library_id, null, {
                          documentId: citation.document_id,
                          highlightChunkId: citation.chunk_id,
                        })
                      }
                    >
                      跳转到知识库文档
                    </Button>
                    <Button
                      type="link"
                      className="citation-jump-button"
                      onClick={() => options?.onEditCitation?.(citation)}
                    >
                      编辑 Chunk
                    </Button>
                    <Button
                      type="link"
                      danger
                      className="citation-jump-button"
                      onClick={() => options?.onDeleteCitation?.(citation)}
                    >
                      删除 Chunk
                    </Button>
                  </div>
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
  const hasToken = Boolean(window.localStorage.getItem(AUTH_TOKEN_KEY));
  return (
    <Layout className="landing-shell">
      <Header className="landing-header">
        <div className="nav-inner">
          <div className="nav-logo-placeholder" aria-label="logo placeholder" />
          <Space size={28} className="nav-actions">
            <Text className="nav-link">社区</Text>
            <Text className="nav-link" onClick={() => navigateToSimple("/login")}>登录</Text>
            <Button className="primary-cta" type="primary" onClick={() => navigateToSimple(hasToken ? "/list/app" : "/login")}>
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
            onClick={() => navigateToSimple(hasToken ? "/list/app" : "/login")}
          >
            立即开始
          </Button>
          <Button size="large" className="hero-secondary-cta" onClick={() => navigateTo("/graph/public")}>
            探索图谱
          </Button>
        </section>
      </Content>
    </Layout>
  );
}

function WorkspaceNav(props: {
  activeNav: NavKey;
  onChange: (key: NavKey) => void;
  username?: string;
  onLogout?: () => void;
}) {
  return (
    <Sider width={112} className="workspace-sider">
      <div className="workspace-sider-inner">
        <div className="workspace-nav-group">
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
        {props.username && props.onLogout ? (
          <div className="workspace-sider-footer">
            <div className="workspace-user-card">
              <Text className="workspace-user-name" ellipsis={{ tooltip: props.username }}>
                {props.username}
              </Text>
            </div>
            <Button type="link" className="workspace-logout-button" onClick={props.onLogout}>
              退出
            </Button>
          </div>
        ) : null}
      </div>
    </Sider>
  );
}

function AuthPage(props: { mode: "login" | "register"; onSuccess: (payload: AuthToken) => void }) {
  const { message } = AntdApp.useApp();
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(values: { username: string; password: string; confirmPassword?: string }) {
    if (props.mode === "register" && values.password !== values.confirmPassword) {
      message.error("两次输入的密码不一致");
      return;
    }
    setSubmitting(true);
    try {
      const payload = await apiRequest<AuthToken>(`/api/auth/${props.mode}`, {
        method: "POST",
        body: JSON.stringify({
          username: values.username.trim(),
          password: values.password,
        }),
      });
      props.onSuccess(payload);
    } catch (error) {
      message.error(error instanceof Error ? error.message : `${props.mode === "login" ? "登录" : "注册"}失败`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Layout className="landing-shell">
      <Content className="landing-content">
        <Card className="auth-card soft-card">
          <Title level={3} className="auth-title">
            {props.mode === "login" ? "登录 IRIS" : "注册 IRIS"}
          </Title>
          <Paragraph className="auth-subtitle">
            使用用户名和密码进入你的科研工作区。
          </Paragraph>
          <Form layout="vertical" onFinish={(values) => void handleSubmit(values as { username: string; password: string; confirmPassword?: string })}>
            <Form.Item label="用户名" name="username" rules={[{ required: true, message: "请输入用户名" }]}>
              <Input size="large" placeholder="请输入用户名" />
            </Form.Item>
            <Form.Item label="密码" name="password" rules={[{ required: true, message: "请输入密码" }]}>
              <Input.Password size="large" placeholder="请输入密码" />
            </Form.Item>
            {props.mode === "register" ? (
              <Form.Item label="确认密码" name="confirmPassword" rules={[{ required: true, message: "请再次输入密码" }]}>
                <Input.Password size="large" placeholder="请再次输入密码" />
              </Form.Item>
            ) : null}
            <div className="auth-actions">
              <Button className="primary-cta" type="primary" htmlType="submit" size="large" loading={submitting} block>
                {props.mode === "login" ? "登录" : "注册"}
              </Button>
              <Button
                type="link"
                onClick={() => navigateToSimple(props.mode === "login" ? "/register" : "/login")}
              >
                {props.mode === "login" ? "没有账号？去注册" : "已有账号？去登录"}
              </Button>
            </div>
          </Form>
        </Card>
      </Content>
    </Layout>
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
          is_public: false,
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
        <Form.Item label="公开到公共图谱" name="is_public" valuePropName="checked">
          <Switch />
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
  agentModeOptions: AgentModeOption[];
  onCancel: () => void;
  onTestConnection: (values: CreateApplicationValues) => Promise<void>;
  onSubmit: (values: CreateApplicationValues) => Promise<void>;
}) {
  const [form] = Form.useForm<CreateApplicationValues>();
  const provider = Form.useWatch("chat_provider", form) ?? "openai";
  const agentMode = Form.useWatch("agent_mode", form) ?? "general";
  const activeProvider = props.modelOptions.find((item) => item.provider === provider) ?? props.modelOptions[0];
  const activeAgentMode = props.agentModeOptions.find((item) => item.key === agentMode) ?? props.agentModeOptions[0];

  useEffect(() => {
    if (!props.open) {
      return;
    }

    const nextValues =
      props.initialValues ?? {
        name: "",
        description: "",
        agent_mode: "general",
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

        <Form.Item label="Agent 模式" name="agent_mode" rules={[{ required: true, message: "请选择 Agent 模式" }]}>
          <Select
            size="large"
            options={props.agentModeOptions.map((item) => ({ value: item.key, label: item.label }))}
          />
        </Form.Item>

        {activeAgentMode ? (
          <div className="agent-mode-panel">
            <div className="agent-mode-panel-head">
              <Text strong>{activeAgentMode.label}</Text>
              <Button
                type="link"
                className="assistant-message-action"
                onClick={() => {
                  form.setFieldsValue({
                    opening_message: activeAgentMode.suggested_opening_message,
                    system_prompt: activeAgentMode.suggested_system_prompt,
                    retrieval_enabled: activeAgentMode.suggested_retrieval_enabled,
                    top_k: activeAgentMode.suggested_top_k,
                    require_citations: activeAgentMode.suggested_require_citations,
                  });
                }}
              >
                套用推荐配置
              </Button>
            </div>
            <Paragraph className="agent-mode-panel-desc">{activeAgentMode.description}</Paragraph>
          </div>
        ) : null}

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

function renderGraphDirectionTitle(direction: GraphResearchDirection) {
  const primaryTopic = direction.topic_ids[0] ?? direction.primary_topic_id;
  const secondaryTopic =
    direction.topic_ids.find((topicId) => topicId !== primaryTopic) ?? direction.topic_ids[1] ?? "";

  return (
    <span className="graph-direction-title-wrap">
      <span className="graph-direction-topic-chip primary">{primaryTopic}</span>
      {secondaryTopic ? <span className="graph-direction-connector">交叉方向</span> : null}
      {secondaryTopic ? <span className="graph-direction-topic-chip secondary">{secondaryTopic}</span> : null}
    </span>
  );
}

function ListPage(props: { activeNav: NavKey; username: string; onLogout: () => void }) {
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
  const [agentModeOptions, setAgentModeOptions] = useState<AgentModeOption[]>([]);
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
      const [items, modeItems] = await Promise.all([
        apiRequest<ChatModelOption[]>("/api/apps/options/models"),
        apiRequest<AgentModeOption[]>("/api/apps/options/agent-modes"),
      ]);
      setModelOptions(items);
      setAgentModeOptions(modeItems);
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
        agent_mode: detail.agent_mode,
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
            grid={{ gutter: 18, xs: 1, md: 2, lg: 2, xl: 2, xxl: 2 }}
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
                      <span className="stat-pill">{item.agent_mode}</span>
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
          agentModeOptions={agentModeOptions}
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
            className="knowledge-list"
            loading={loadingLibraries}
            grid={{ gutter: 18, xs: 1, md: 2, lg: 3, xl: 4, xxl: 4 }}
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
                  is_public: editingLibrary.is_public,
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
        username={props.username}
        onLogout={props.onLogout}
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

function DetailPage(props: {
  datasetId: number | null;
  label: string | null;
  documentId: number | null;
  highlightChunkId: number | null;
  username: string;
  onLogout: () => void;
}) {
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
  const [expandedDocumentId, setExpandedDocumentId] = useState<number | null>(null);
  const [documentChunks, setDocumentChunks] = useState<Record<number, DocumentDetail>>({});
  const [loadingDocumentId, setLoadingDocumentId] = useState<number | null>(null);
  const [documentForm] = Form.useForm<CreateDocumentValues>();
  const markdownInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const localFileInputRef = useRef<HTMLInputElement>(null);
  const sourceFlowInputRef = useRef<HTMLInputElement>(null);
  const documentTableRef = useRef<HTMLDivElement | null>(null);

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
    if (!props.documentId || filteredDocuments.length === 0) {
      return;
    }
    const targetIndex = filteredDocuments.findIndex((item) => item.id === props.documentId);
    if (targetIndex === -1) {
      return;
    }
    const targetPage = Math.floor(targetIndex / PAGE_SIZE) + 1;
    if (targetPage !== page) {
      setPage(targetPage);
    }
  }, [filteredDocuments, props.documentId, page]);

  useEffect(() => {
    if (!props.documentId) {
      return;
    }
    const timer = window.setTimeout(() => {
      const row = documentTableRef.current?.querySelector(".highlighted-document-row");
      if (row instanceof HTMLElement) {
        row.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [page, pagedDocuments, props.documentId]);

  useEffect(() => {
    if (props.documentId !== null) {
      void handleToggleDocumentExpand(props.documentId, true);
    }
  }, [props.documentId]);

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

  async function loadDocumentChunks(documentId: number) {
    if (!library) {
      return;
    }
    if (documentChunks[documentId]) {
      return;
    }
    setLoadingDocumentId(documentId);
    try {
      const detail = await apiRequest<DocumentDetail>(`/api/libraries/${library.id}/documents/${documentId}`);
      setDocumentChunks((current) => ({ ...current, [documentId]: detail }));
    } catch (error) {
      message.error(error instanceof Error ? error.message : "加载文档分块失败");
    } finally {
      setLoadingDocumentId(null);
    }
  }

  async function handleToggleDocumentExpand(documentId: number, forceOpen = false) {
    const nextExpanded = forceOpen ? documentId : expandedDocumentId === documentId ? null : documentId;
    setExpandedDocumentId(nextExpanded);
    if (nextExpanded !== null) {
      await loadDocumentChunks(nextExpanded);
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
      if (props.label === "note") {
        navigateTo("/detail/knowlege", library.id);
      }
    } catch (error) {
      message.error(error instanceof Error ? error.message : "创建文件失败");
    } finally {
      setDocumentSubmitting(false);
    }
  }

  useEffect(() => {
    if (props.label === "note") {
      documentForm.setFieldsValue({
        title: "",
        content: "",
        label: "note",
      });
    }
  }, [documentForm, props.label]);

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
      await apiRequest(`/api/libraries/${library.id}/documents/import-pdf`, {
        method: "POST",
        body: formData,
      });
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
      await apiRequest(`/api/libraries/${library.id}/documents/import-pdf`, {
        method: "POST",
        body: formData,
      });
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

  function renderCustomTextStep() {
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

        <div className="chunking-section-head">
          <Title level={4} className="chunking-section-title">
            自定义文本
          </Title>
          <Text className="chunking-section-desc">
            手动输入一段文本并作为 Note 写入当前知识库，适合沉淀总结、灵感和阶段性结论。
          </Text>
        </div>

        <div className="confirm-upload-layout">
          <div className="confirm-upload-card">
            <Form
              form={documentForm}
              layout="vertical"
              initialValues={{ title: "", content: "", label: "note" }}
              onFinish={(values) => void handleCreateManualDocument(values)}
            >
              <Form.Item label="名称" name="title" rules={[{ required: true, message: "请输入名称" }]}>
                <Input size="large" placeholder="例如：论文阅读总结 / 灵感记录" />
              </Form.Item>
              <Form.Item name="label" hidden>
                <Input />
              </Form.Item>
              <Form.Item label="内容" name="content" rules={[{ required: true, message: "请输入内容" }]}>
                <TextArea rows={16} placeholder="输入需要沉淀到知识库的文本内容" />
              </Form.Item>
              <div className="source-flow-footer source-flow-footer-between">
                <Button size="large" onClick={() => navigateTo("/detail/knowlege", library!.id)}>
                  取消
                </Button>
                <Button
                  className="primary-cta source-next-button"
                  type="primary"
                  size="large"
                  htmlType="submit"
                  loading={documentSubmitting}
                >
                  确认创建
                </Button>
              </div>
            </Form>
          </div>

          <aside className="chunking-side-card">
            <Title level={5} className="chunking-side-title">
              写入说明
            </Title>
            <div className="chunking-summary-list">
              <div className="chunking-summary-item">
                <Text className="chunking-summary-key">文档类型</Text>
                <Text className="chunking-summary-value">Note</Text>
              </div>
              <div className="chunking-summary-item">
                <Text className="chunking-summary-key">写入方式</Text>
                <Text className="chunking-summary-value">手动文本录入</Text>
              </div>
              <div className="chunking-summary-item">
                <Text className="chunking-summary-key">后续处理</Text>
                <Text className="chunking-summary-value">自动切片并建立向量索引</Text>
              </div>
            </div>
          </aside>
        </div>
      </section>
    );
  }

  const columns = [
    {
      title: "名称",
      dataIndex: "title",
      key: "title",
      render: (value: string, item: DocumentSummary) => (
        <button
          type="button"
          className="document-title-button"
          onClick={() => void handleToggleDocumentExpand(item.id)}
        >
          <Text strong>{value}</Text>
        </button>
      ),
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
        username={props.username}
        onLogout={props.onLogout}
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
          ) : props.label === "note" ? (
            renderCustomTextStep()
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

                <div ref={documentTableRef}>
                  <Table
                    rowKey="id"
                    columns={columns}
                    dataSource={pagedDocuments}
                    pagination={false}
                    className="file-table"
                    expandable={{
                      expandedRowKeys: expandedDocumentId !== null ? [expandedDocumentId] : [],
                      onExpand: (expanded, record) => {
                        void handleToggleDocumentExpand(record.id, expanded);
                      },
                      expandedRowRender: (record: DocumentSummary) => {
                        const detail = documentChunks[record.id];
                        const isLoading = loadingDocumentId === record.id;
                        if (isLoading) {
                          return (
                            <div className="document-chunk-loading">
                              <Spin size="small" />
                            </div>
                          );
                        }
                        if (!detail || detail.chunks.length === 0) {
                          return (
                            <div className="document-chunk-empty">
                              <Text type="secondary">当前文档还没有可展示的 chunks</Text>
                            </div>
                          );
                        }
                        return (
                          <div className="document-chunk-list">
                            {detail.chunks.map((chunk) => (
                              <div
                                key={chunk.id}
                                className={
                                  props.highlightChunkId !== null && chunk.id === props.highlightChunkId
                                    ? "document-chunk-card highlighted"
                                    : "document-chunk-card"
                                }
                              >
                                <div className="document-chunk-meta">
                                  <Text className="document-chunk-index">Chunk {chunk.chunk_index + 1}</Text>
                                  <Text type="secondary">
                                    {chunk.page_number ? `第 ${chunk.page_number} 页` : "无页码"}
                                  </Text>
                                </div>
                                <Paragraph className="document-chunk-content">{chunk.content}</Paragraph>
                              </div>
                            ))}
                          </div>
                        );
                      },
                    }}
                    rowClassName={(record: DocumentSummary) =>
                      props.documentId !== null && record.id === props.documentId ? "highlighted-document-row" : ""
                    }
                  />
                </div>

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

                <div className="config-block">
                  <Text className="config-label">公开到公共图谱</Text>
                  <Switch
                    checked={library.is_public}
                    onChange={(checked) => void saveLibraryConfig({ is_public: checked })}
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

function ChatPage(props: { appId: number | null; conversationId: number | null; username: string; onLogout: () => void }) {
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
  const [editingCitation, setEditingCitation] = useState<CitationChunk | null>(null);
  const [editingCitationContent, setEditingCitationContent] = useState("");
  const [savingCitation, setSavingCitation] = useState(false);
  const [needsReplyRegeneration, setNeedsReplyRegeneration] = useState(false);
  const [regeneratingReply, setRegeneratingReply] = useState(false);
  const [savingNoteMessage, setSavingNoteMessage] = useState<MessageRecord | null>(null);
  const [noteTargetLibraryId, setNoteTargetLibraryId] = useState<number | null>(null);
  const [noteSuggestionDraft, setNoteSuggestionDraft] = useState<NoteDraft | null>(null);
  const [traceModalOpen, setTraceModalOpen] = useState(false);
  const [traceLoading, setTraceLoading] = useState(false);
  const [activeTrace, setActiveTrace] = useState<ChatTraceDetail | null>(null);
  const messageListRef = useRef<HTMLDivElement | null>(null);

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
    const pendingContent = inputValue.trim();
    const optimisticUserMessage: MessageRecord = {
      id: -Date.now(),
      conversation_id: activeConversation.id,
      role: "user",
      content: pendingContent,
      created_at: new Date().toISOString(),
    };
    setActiveConversation((current) =>
      current
        ? {
            ...current,
            messages: [...current.messages, optimisticUserMessage],
          }
        : current
    );
    setInputValue("");
    setReplying(true);
    try {
      const result = await apiRequest<ChatReplyResult>(`/api/apps/conversations/${activeConversation.id}/reply`, {
        method: "POST",
        body: JSON.stringify({ content: pendingContent }),
      });
      setActiveConversation((current) =>
        current
          ? {
              ...current,
              messages: [
                ...current.messages.filter((item) => item.id !== optimisticUserMessage.id),
                result.user_message,
                result.assistant_message,
              ],
            }
          : current
      );
      if (result.citations.length > 0) {
        setMessageCitations((current) => ({
          ...current,
          [result.assistant_message.id]: result.citations,
        }));
      }
      if (activeAppId) {
        await loadConversations(activeAppId);
      }
    } catch (error) {
      setActiveConversation((current) =>
        current
          ? {
              ...current,
              messages: current.messages.filter((item) => item.id !== optimisticUserMessage.id),
            }
          : current
      );
      setInputValue((current) => (current ? `${pendingContent}\n${current}` : pendingContent));
      message.error(error instanceof Error ? error.message : "发送消息失败");
    } finally {
      setReplying(false);
    }
  }

  useEffect(() => {
    const container = messageListRef.current;
    if (!container || !activeConversation) {
      return;
    }
    container.scrollTo({
      top: container.scrollHeight,
      behavior: "smooth",
    });
  }, [activeConversation?.messages.length, props.conversationId]);

  async function handleSaveCitationChunk() {
    if (!editingCitation || !editingCitationContent.trim()) {
      return;
    }
    setSavingCitation(true);
    try {
      await apiRequest<ChunkRecord>(
        `/api/libraries/${editingCitation.library_id}/documents/${editingCitation.document_id}/chunks/${editingCitation.chunk_id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ content: editingCitationContent.trim() } satisfies ChunkUpdatePayload),
        }
      );
      message.success("Chunk 已更新，下一轮对话将使用新内容");
      setNeedsReplyRegeneration(true);
      setEditingCitation(null);
      setEditingCitationContent("");
    } catch (error) {
      message.error(error instanceof Error ? error.message : "更新 chunk 失败");
    } finally {
      setSavingCitation(false);
    }
  }

  async function handleDeleteCitationChunk(citation: CitationChunk) {
    try {
      await apiRequest<DocumentDetail>(
        `/api/libraries/${citation.library_id}/documents/${citation.document_id}/chunks/${citation.chunk_id}`,
        {
          method: "DELETE",
        }
      );
      setMessageCitations((current) =>
        Object.fromEntries(
          Object.entries(current).map(([messageId, items]) => [
            messageId,
            items.filter((item) => item.chunk_id !== citation.chunk_id),
          ])
        )
      );
      message.success("Chunk 已删除，下一轮对话将不再检索到该内容");
      setNeedsReplyRegeneration(true);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "删除 chunk 失败");
    }
  }

  async function handleRegenerateLastReply() {
    if (!activeConversation) {
      return;
    }
    setRegeneratingReply(true);
    try {
      const result = await apiRequest<ChatReplyRegenerateResult>(
        `/api/apps/conversations/${activeConversation.id}/regenerate-last-reply`,
        {
          method: "POST",
          body: JSON.stringify({}),
        }
      );

      setActiveConversation((current) => {
        if (!current) {
          return current;
        }
        const nextMessages = [...current.messages];
        const lastAssistantIndex = [...nextMessages]
          .map((item, index) => ({ item, index }))
          .reverse()
          .find(({ item }) => item.role === "assistant")?.index;
        if (lastAssistantIndex === undefined) {
          nextMessages.push(result.assistant_message);
        } else {
          nextMessages[lastAssistantIndex] = result.assistant_message;
        }
        return {
          ...current,
          messages: nextMessages,
        };
      });
      setMessageCitations((current) => ({
        ...current,
        [result.assistant_message.id]: result.citations,
      }));
      setNeedsReplyRegeneration(false);
      message.success("已基于最新 chunk 重新生成回答");
    } catch (error) {
      message.error(error instanceof Error ? error.message : "重新生成回答失败");
    } finally {
      setRegeneratingReply(false);
    }
  }

  function shouldSuggestNoteSave(messageRecord: MessageRecord) {
    if (!activeConversation || messageRecord.role !== "assistant") {
      return false;
    }
    if (activeConversation.libraries.length === 0) {
      return false;
    }
    const content = messageRecord.content.trim();
    if (content.length < 220) {
      return false;
    }
    const headingCount = (content.match(/^##\s/gm) ?? []).length;
    const bulletCount = (content.match(/^\s*[-*]\s/gm) ?? []).length;
    const keywordMatched = /(总结|综述|创新点|局限性|研究问题|可行切入点|实验结论|核心方法)/.test(content);
    return headingCount >= 2 || bulletCount >= 4 || keywordMatched;
  }

  function openSuggestedNoteSave(messageRecord: MessageRecord) {
    const libraries = activeConversation?.libraries ?? [];
    setNoteSuggestionDraft({
      title: `${activeConversation?.title ?? "会话"}-总结-${new Date().toLocaleString("zh-CN")}`,
      content: messageRecord.content,
      libraryId: noteTargetLibraryId ?? libraries[0]?.id ?? null,
      messageId: messageRecord.id,
    });
  }

  async function handleConfirmSuggestedNoteSave() {
    if (!noteSuggestionDraft) {
      return;
    }
    const messageRecord =
      activeConversation?.messages.find((item) => item.id === noteSuggestionDraft.messageId) ?? null;
    if (!messageRecord || !noteSuggestionDraft.libraryId) {
      message.warning("缺少有效的保存目标");
      return;
    }

    setSavingNoteMessage(messageRecord);
    try {
      await apiRequest(`/api/libraries/${noteSuggestionDraft.libraryId}/documents`, {
        method: "POST",
        body: JSON.stringify({
          title: noteSuggestionDraft.title,
          content: noteSuggestionDraft.content,
          label: "note",
          source_format: "markdown",
        }),
      });
      message.success("已将本轮总结保存到知识库 Note");
      setNoteSuggestionDraft(null);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "保存总结到知识库失败");
    } finally {
      setSavingNoteMessage(null);
    }
  }

  async function handleOpenTrace(messageId: number) {
    setTraceLoading(true);
    setTraceModalOpen(true);
    try {
      const detail = await apiRequest<ChatTraceDetail>(`/api/apps/messages/${messageId}/trace`);
      setActiveTrace(detail);
    } catch (error) {
      setTraceModalOpen(false);
      message.error(error instanceof Error ? error.message : "加载调用链路失败");
    } finally {
      setTraceLoading(false);
    }
  }

  const activeApp = applications.find((item) => item.id === activeAppId) ?? null;
  const activeTemplates = AGENT_PROMPT_TEMPLATES[activeConversation?.agent_mode_snapshot ?? "general"] ?? AGENT_PROMPT_TEMPLATES.general;
  const activeOutputStructure =
    AGENT_OUTPUT_STRUCTURES[activeConversation?.agent_mode_snapshot ?? "general"] ?? AGENT_OUTPUT_STRUCTURES.general;

  return (
    <Layout className="workspace-shell">
      <WorkspaceNav
        activeNav="chat"
        username={props.username}
        onLogout={props.onLogout}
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
                        {` · 模式 ${activeConversation.agent_mode_snapshot}`}
                        {activeConversation.libraries.length > 0
                          ? ` · 已关联 ${activeConversation.libraries.length} 个知识库`
                          : " · 未关联知识库"}
                      </Text>
                      <div className="chat-mode-template-strip">
                        {activeTemplates.map((template) => (
                          <button
                            type="button"
                            key={template.title}
                            className="chat-mode-template-card"
                            onClick={() => setInputValue(template.prompt)}
                          >
                            <span className="chat-mode-template-title">{template.title}</span>
                            <span className="chat-mode-template-text">{template.prompt}</span>
                          </button>
                        ))}
                      </div>
                      <div className="chat-output-structure">
                        <Text className="chat-output-structure-title">{activeOutputStructure.title}</Text>
                        <div className="chat-output-structure-pills">
                          {activeOutputStructure.sections.map((section) => (
                            <span key={section} className="chat-output-pill">
                              {section}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                    {activeConversation.libraries.length > 0 ? (
                      <div className="chat-note-save-toolbar">
                        <Text className="chat-note-save-label">回答保存到</Text>
                        <Select
                          size="middle"
                          value={noteTargetLibraryId ?? activeConversation.libraries[0]?.id}
                          onChange={setNoteTargetLibraryId}
                          options={activeConversation.libraries.map((item) => ({
                            value: item.id,
                            label: item.name,
                          }))}
                        />
                      </div>
                    ) : null}
                    {needsReplyRegeneration ? (
                      <div className="chat-regenerate-banner">
                        <Text className="chat-regenerate-text">
                          检测到引用 chunk 已被修正，可基于当前问题重新生成上一条回答。
                        </Text>
                        <Button
                          className="primary-cta"
                          type="primary"
                          loading={regeneratingReply}
                          onClick={() => void handleRegenerateLastReply()}
                        >
                          重新生成回答
                        </Button>
                      </div>
                    ) : null}
                  </div>

                  <div ref={messageListRef} className="chat-thread-messages">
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
                                <>
                                  {renderAssistantMessageWithCitations(item.content, citations, {
                                    onEditCitation: (citation) => {
                                      setEditingCitation(citation);
                                      setEditingCitationContent(citation.content);
                                    },
                                    onDeleteCitation: (citation) => {
                                      void handleDeleteCitationChunk(citation);
                                    },
                                  })}
                                  <div className="assistant-message-actions">
                                    {shouldSuggestNoteSave(item) ? (
                                      <Button
                                        type="link"
                                        className="assistant-message-action suggested-note-action"
                                        onClick={() => openSuggestedNoteSave(item)}
                                      >
                                        建议沉淀为 Note
                                      </Button>
                                    ) : null}
                                    <Button
                                      type="link"
                                      className="assistant-message-action"
                                      onClick={() => void handleOpenTrace(item.id)}
                                    >
                                      查看过程
                                    </Button>
                                  </div>
                                </>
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
                        disabled={!inputValue.trim() || replying}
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
      <Modal
        open={editingCitation !== null}
        title="编辑 Chunk"
        onCancel={() => {
          setEditingCitation(null);
          setEditingCitationContent("");
        }}
        onOk={() => void handleSaveCitationChunk()}
        okText="保存"
        cancelText="取消"
        confirmLoading={savingCitation}
        destroyOnHidden
      >
        <TextArea
          rows={10}
          value={editingCitationContent}
          onChange={(event) => setEditingCitationContent(event.target.value)}
        />
      </Modal>
      <Modal
        open={traceModalOpen}
        title="调用链路日志"
        footer={null}
        width={860}
        onCancel={() => {
          setTraceModalOpen(false);
          setActiveTrace(null);
        }}
        destroyOnHidden
      >
        {traceLoading || !activeTrace ? (
          <div className="detail-loading">
            <Spin />
          </div>
        ) : (
          <div className="trace-modal-content">
            <div className="trace-stat-grid">
              <div className="trace-stat-card">
                <Text type="secondary">模型</Text>
                <Title level={5}>{activeTrace.provider} / {activeTrace.model}</Title>
              </div>
              <div className="trace-stat-card">
                <Text type="secondary">耗时</Text>
                <Title level={5}>{activeTrace.response_time_ms} ms</Title>
              </div>
              <div className="trace-stat-card">
                <Text type="secondary">检索结果</Text>
                <Title level={5}>{activeTrace.citations.length} chunks</Title>
              </div>
              <div className="trace-stat-card">
                <Text type="secondary">Fallback</Text>
                <Title level={5}>{activeTrace.fallback_used ? "已触发" : "未触发"}</Title>
              </div>
            </div>

            <div className="trace-section">
              <Text className="trace-section-title">请求参数</Text>
              <div className="trace-pill-row">
                <span className="stat-pill">temperature {activeTrace.temperature}</span>
                <span className="stat-pill">max_tokens {activeTrace.max_tokens}</span>
                <span className="stat-pill">top_k {activeTrace.top_k}</span>
                <span className="stat-pill">
                  {activeTrace.retrieval_enabled ? "启用检索" : "未启用检索"}
                </span>
              </div>
            </div>

            <div className="trace-section">
              <Text className="trace-section-title">关联知识库</Text>
              <div className="trace-library-list">
                {activeTrace.libraries.map((library) => (
                  <div key={library.id} className="trace-library-card">
                    <Text strong>{library.name}</Text>
                    <Text type="secondary">{library.index_model}</Text>
                  </div>
                ))}
              </div>
            </div>

            <div className="trace-section">
              <Text className="trace-section-title">用户问题</Text>
              <div className="trace-block">{activeTrace.user_input}</div>
            </div>

            <div className="trace-section">
              <Text className="trace-section-title">命中 Chunk</Text>
              <div className="trace-citation-list">
                {activeTrace.citations.length === 0 ? (
                  <Text type="secondary">本轮没有命中知识库 chunk。</Text>
                ) : (
                  activeTrace.citations.map((citation, index) => (
                    <div key={`${citation.chunk_id}-${index}`} className="trace-citation-card">
                      <div className="trace-citation-head">
                        <Text strong>
                          [{index + 1}] {citation.document_title}
                        </Text>
                        <Text type="secondary">
                          {citation.library_name} · chunk {citation.chunk_index} · score {citation.score.toFixed(4)}
                        </Text>
                      </div>
                      <div className="trace-block compact">{citation.content}</div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="trace-section">
              <Text className="trace-section-title">实际发送给模型的上下文</Text>
              <div className="trace-message-list">
                {activeTrace.llm_messages.map((item, index) => (
                  <div key={`${item.role}-${index}`} className="trace-message-card">
                    <Text className="trace-message-role">{item.role}</Text>
                    <div className="trace-block compact">{item.content}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
      <Modal
        open={noteSuggestionDraft !== null}
        title="将本轮结果反哺到知识库"
        onCancel={() => setNoteSuggestionDraft(null)}
        onOk={() => void handleConfirmSuggestedNoteSave()}
        okText="确认保存"
        cancelText="取消"
        confirmLoading={savingNoteMessage !== null}
        destroyOnHidden
      >
        {noteSuggestionDraft ? (
          <div className="note-suggestion-modal">
            <Form layout="vertical">
              <Form.Item label="标题">
                <Input
                  value={noteSuggestionDraft.title}
                  onChange={(event) =>
                    setNoteSuggestionDraft((current) =>
                      current ? { ...current, title: event.target.value } : current
                    )
                  }
                />
              </Form.Item>
              <Form.Item label="保存到知识库">
                <Select
                  value={noteSuggestionDraft.libraryId ?? undefined}
                  onChange={(value) =>
                    setNoteSuggestionDraft((current) =>
                      current ? { ...current, libraryId: value } : current
                    )
                  }
                  options={(activeConversation?.libraries ?? []).map((item) => ({
                    value: item.id,
                    label: item.name,
                  }))}
                />
              </Form.Item>
              <Form.Item label="内容">
                <TextArea
                  rows={10}
                  value={noteSuggestionDraft.content}
                  onChange={(event) =>
                    setNoteSuggestionDraft((current) =>
                      current ? { ...current, content: event.target.value } : current
                    )
                  }
                />
              </Form.Item>
            </Form>
          </div>
        ) : null}
      </Modal>
    </Layout>
  );
}

function PublicGraphPage(props: { username: string; onLogout: () => void }) {
  const { message } = AntdApp.useApp();
  const [graph, setGraph] = useState<KnowledgeGraphSnapshot | null>(null);
  const [analytics, setAnalytics] = useState<PublicGraphAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [directions, setDirections] = useState<GraphResearchDirection[]>([]);
  const [topicPackage, setTopicPackage] = useState<GraphTopicDocumentPackage | null>(null);
  const [packageLoading, setPackageLoading] = useState(false);
  const [libraries, setLibraries] = useState<LibrarySummary[]>([]);
  const [selectedLibraryId, setSelectedLibraryId] = useState<number | null>(null);
  const [cloneLoading, setCloneLoading] = useState(false);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<number[]>([]);
  const [cloneStrategy, setCloneStrategy] = useState<GraphCloneStrategy>("skip");
  const [clonePreview, setClonePreview] = useState<GraphTopicClonePreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [clonePreviewOpen, setClonePreviewOpen] = useState(false);
  const chartRef = useRef<HTMLDivElement | null>(null);
  const clonePanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const [snapshot, libraryItems, directionItems, analyticsPayload] = await Promise.all([
          apiRequest<KnowledgeGraphSnapshot>("/api/libraries/graph/public"),
          apiRequest<LibrarySummary[]>("/api/libraries"),
          apiRequest<GraphResearchDirectionList>("/api/libraries/graph/public/directions"),
          apiRequest<PublicGraphAnalytics>("/api/libraries/graph/public/analytics"),
        ]);
        setGraph(snapshot);
        setSelectedNode(snapshot.nodes[0] ?? null);
        setLibraries(libraryItems);
        setSelectedLibraryId(libraryItems[0]?.id ?? null);
        setDirections(directionItems.items);
        setAnalytics(analyticsPayload);
      } catch (error) {
        message.error(error instanceof Error ? error.message : "加载公共知识图谱失败");
      } finally {
        setLoading(false);
      }
    })();
  }, [message]);

  useEffect(() => {
    if (!selectedNode) {
      setTopicPackage(null);
      return;
    }

    void (async () => {
      setPackageLoading(true);
      try {
        const payload = await apiRequest<GraphTopicDocumentPackage>(
          `/api/libraries/graph/public/topics/${encodeURIComponent(selectedNode.id)}/documents`
        );
        setTopicPackage(payload);
        setSelectedDocumentIds(payload.documents.map((item) => item.document_id));
      } catch (error) {
        setTopicPackage(null);
        setSelectedDocumentIds([]);
        message.error(error instanceof Error ? error.message : "加载主题文献包失败");
      } finally {
        setPackageLoading(false);
      }
    })();
  }, [message, selectedNode]);

  useEffect(() => {
    if (!chartRef.current || !graph) {
      return;
    }

    const chart = echarts.init(chartRef.current);
    chart.setOption({
      backgroundColor: "transparent",
      tooltip: {
        trigger: "item",
      },
      series: [
        {
          type: "graph",
          layout: "force",
          roam: true,
          draggable: true,
          symbolSize: (value: number[]) => Math.max(28, Math.min(72, value[0] * 2.2)),
          force: {
            repulsion: 260,
            edgeLength: [60, 150],
          },
          label: {
            show: true,
            color: "#16324f",
            fontSize: 13,
            formatter: "{b}",
          },
          lineStyle: {
            color: "rgba(37, 99, 235, 0.28)",
            width: 1.2,
          },
          itemStyle: {
            color: "#dbeafe",
            borderColor: "#60a5fa",
            borderWidth: 1.5,
          },
          emphasis: {
            focus: "adjacency",
            itemStyle: {
              color: "#2563eb",
              borderColor: "#1d4ed8",
            },
            label: {
              color: "#ffffff",
            },
          },
          data: graph.nodes.map((node) => ({
            id: node.id,
            name: node.label,
            value: [node.weight],
          })),
          links: graph.edges.map((edge) => ({
            source: edge.source,
            target: edge.target,
            value: edge.weight,
          })),
        },
      ],
    });

    chart.on("click", (params) => {
      if (params.dataType !== "node") {
        return;
      }
      const nodeId =
        typeof params.data === "object" && params.data !== null && "id" in params.data
          ? String(params.data.id)
          : null;
      if (!nodeId) {
        return;
      }
      const node = graph.nodes.find((item) => item.id === nodeId);
      if (node) {
        setSelectedNode(node);
      }
    });

    const handleResize = () => chart.resize();
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      chart.dispose();
    };
  }, [graph]);

  const relatedEdges = useMemo(() => {
    if (!graph || !selectedNode) {
      return [];
    }
    return graph.edges.filter(
      (edge) => edge.source === selectedNode.id || edge.target === selectedNode.id
    );
  }, [graph, selectedNode]);

  function scrollToClonePanel() {
    window.setTimeout(() => {
      clonePanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 120);
  }

  function handlePrepareClone(primaryTopicId: string) {
    const node = graph?.nodes.find((item) => item.id === primaryTopicId) ?? null;
    if (!node) {
      return;
    }
    setSelectedNode(node);
    scrollToClonePanel();
  }

  async function handleOpenClonePreview() {
    if (!selectedNode || !selectedLibraryId) {
      message.warning("请先选择目标知识库");
      return;
    }
    if (selectedDocumentIds.length === 0) {
      message.warning("请至少选择一篇文献");
      return;
    }

    setPreviewLoading(true);
    try {
      const preview = await apiRequest<GraphTopicClonePreview>(
        `/api/libraries/graph/public/topics/${encodeURIComponent(selectedNode.id)}/clone-preview`,
        {
          method: "POST",
          body: JSON.stringify({
            library_id: selectedLibraryId,
            document_ids: selectedDocumentIds,
            strategy: cloneStrategy,
          }),
        }
      );
      setClonePreview(preview);
      setClonePreviewOpen(true);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "加载克隆预检查失败");
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleCloneTopicPackage() {
    if (!selectedNode || !selectedLibraryId) {
      return;
    }
    setCloneLoading(true);
    try {
      const result = await apiRequest<GraphTopicCloneResult>(
        `/api/libraries/graph/public/topics/${encodeURIComponent(selectedNode.id)}/clone`,
        {
          method: "POST",
          body: JSON.stringify({
            library_id: selectedLibraryId,
            document_ids: selectedDocumentIds,
            strategy: cloneStrategy,
          }),
        }
      );
      message.success(
        `已克隆 ${result.cloned_document_count} 篇文献，新增 ${result.cloned_chunk_count} 个 chunk，跳过 ${result.skipped_document_count} 篇`
      );
      setClonePreviewOpen(false);
      setClonePreview(null);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "克隆文献包失败");
    } finally {
      setCloneLoading(false);
    }
  }

  const allSelected =
    topicPackage !== null &&
    topicPackage.documents.length > 0 &&
    selectedDocumentIds.length === topicPackage.documents.length;

  return (
    <Layout className="workspace-shell">
      <WorkspaceNav
        activeNav="graph"
        username={props.username}
        onLogout={props.onLogout}
        onChange={(key) => {
          navigateTo(navKeyToRoute(key));
        }}
      />
      <Layout className="workspace-main">
        <Content className="workspace-content">
          <div className="graph-page-layout">
            <section className="workspace-panel graph-main-panel">
              <div className="graph-hero">
                <div>
                  <Title level={2} className="graph-title">
                    公共知识图谱
                  </Title>
                  <Paragraph className="graph-subtitle">
                    从高频 Source 片段中抽取主题共现关系，帮助科研小白快速感知领域结构与热点交叉方向。
                  </Paragraph>
                </div>
                <Button className="primary-cta" type="primary" onClick={() => navigateTo("/list/knowlege")}>
                  去创建知识库
                </Button>
              </div>

              {analytics ? (
                <div className="graph-overview-grid">
                  <div className="graph-overview-card">
                    <Text type="secondary">Source 文档总数</Text>
                    <Title level={3}>{analytics.total_source_documents}</Title>
                  </div>
                  <div className="graph-overview-card">
                    <Text type="secondary">Source Chunk 总数</Text>
                    <Title level={3}>{analytics.total_source_chunks}</Title>
                  </div>
                  <div className="graph-overview-card">
                    <Text type="secondary">活跃知识库数</Text>
                    <Title level={3}>{analytics.active_library_count}</Title>
                  </div>
                </div>
              ) : null}

              {analytics ? (
                <div className="graph-chart-grid">
                  <div className="graph-mini-chart-card">
                    <Title level={5} className="graph-mini-chart-title">
                      主题分布
                    </Title>
                    <div className="graph-metric-list">
                      {analytics.topic_distribution.map((item) => (
                        <div key={item.label} className="graph-metric-row">
                          <Text>{item.label}</Text>
                          <div className="graph-metric-bar-wrap">
                            <div
                              className="graph-metric-bar"
                              style={{
                                width: `${Math.max(
                                  10,
                                  (item.value / Math.max(...analytics.topic_distribution.map((entry) => entry.value), 1)) * 100
                                )}%`,
                              }}
                            />
                          </div>
                          <Text type="secondary">{item.value}</Text>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="graph-mini-chart-card">
                    <Title level={5} className="graph-mini-chart-title">
                      知识库贡献
                    </Title>
                    <div className="graph-metric-list">
                      {analytics.library_contributions.map((item) => (
                        <div key={item.label} className="graph-metric-row">
                          <Text>{item.label}</Text>
                          <div className="graph-metric-bar-wrap">
                            <div
                              className="graph-metric-bar alt"
                              style={{
                                width: `${Math.max(
                                  10,
                                  (item.value / Math.max(...analytics.library_contributions.map((entry) => entry.value), 1)) * 100
                                )}%`,
                              }}
                            />
                          </div>
                          <Text type="secondary">{item.value}</Text>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="graph-directions-section">
                <div className="graph-directions-header">
                  <Title level={4} className="graph-side-title">
                    推荐方向
                  </Title>
                  <Text type="secondary">基于公共知识图谱的高频交叉主题自动生成</Text>
                </div>
                <div className="graph-directions-grid">
                  {directions.map((direction) => (
                    <div key={direction.id} className="graph-direction-card">
                      <div className="graph-direction-top">
                        <Title level={5} className="graph-direction-title">
                          {renderGraphDirectionTitle(direction)}
                        </Title>
                        <span className="stat-pill">{direction.package_document_count} 篇基础文献</span>
                      </div>
                      <Paragraph className="graph-direction-summary">{direction.summary}</Paragraph>
                      <Text className="graph-direction-reason">{direction.recommended_reason}</Text>
                      <div className="graph-direction-stats">
                        <span className="graph-direction-stat">
                          {direction.supporting_document_count} 篇支撑文献
                        </span>
                        <span className="graph-direction-stat">
                          {direction.supporting_library_count} 个知识库
                        </span>
                      </div>
                      <div className="graph-direction-actions">
                        <Button
                          className="app-secondary-button"
                          onClick={() => {
                            handlePrepareClone(direction.primary_topic_id);
                          }}
                        >
                          查看主题
                        </Button>
                        <Button
                          className="primary-cta"
                          type="primary"
                          onClick={() => {
                            handlePrepareClone(direction.primary_topic_id);
                          }}
                        >
                          准备克隆
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {loading ? (
                <div className="detail-loading">
                  <Spin size="large" />
                </div>
              ) : (
                <div ref={chartRef} className="graph-canvas" />
              )}
            </section>

            <aside className="workspace-panel graph-side-panel">
              <Title level={4} className="graph-side-title">
                主题详情
              </Title>
              {selectedNode ? (
                <div className="graph-topic-card">
                  <Title level={3} className="graph-topic-name">
                    {selectedNode.label}
                  </Title>
                  <div className="graph-topic-stats">
                    <span className="stat-pill">{selectedNode.weight} 次共现</span>
                    <span className="stat-pill">{selectedNode.document_count} 篇文档</span>
                    <span className="stat-pill">{selectedNode.library_count} 个知识库</span>
                  </div>
                  <div className="graph-related-list">
                    <Text className="graph-related-title">相邻主题</Text>
                    {relatedEdges.length === 0 ? (
                      <Text type="secondary">当前暂无相邻主题</Text>
                    ) : (
                      relatedEdges.map((edge) => {
                        const otherId = edge.source === selectedNode.id ? edge.target : edge.source;
                        const otherNode = graph?.nodes.find((node) => node.id === otherId);
                        return (
                          <div key={`${edge.source}-${edge.target}`} className="graph-related-item">
                            <Text>{otherNode?.label ?? otherId}</Text>
                            <Text type="secondary">共现 {edge.weight}</Text>
                          </div>
                        );
                      })
                    )}
                  </div>
                  <div className="graph-package-section">
                    <div className="graph-package-header">
                      <Text className="graph-related-title">核心文献包</Text>
                      <Space size={10}>
                        {topicPackage ? (
                          <Text type="secondary">
                            {topicPackage.document_count} 篇 / {topicPackage.total_chunk_count} chunks
                          </Text>
                        ) : null}
                        {topicPackage && topicPackage.documents.length > 0 ? (
                          <Checkbox
                            checked={allSelected}
                            onChange={(event) =>
                              setSelectedDocumentIds(
                                event.target.checked
                                  ? topicPackage.documents.map((item) => item.document_id)
                                  : []
                              )
                            }
                          >
                            全选
                          </Checkbox>
                        ) : null}
                      </Space>
                    </div>
                    {packageLoading ? (
                      <div className="graph-package-loading">
                        <Spin />
                      </div>
                    ) : topicPackage && topicPackage.documents.length > 0 ? (
                      <div className="graph-package-list">
                        {topicPackage.documents.map((document) => (
                          <div
                            key={document.document_id}
                          >
                            <div
                              className={`graph-doc-card ${
                                selectedDocumentIds.includes(document.document_id) ? "selected" : ""
                              }`}
                            >
                              <div className="graph-doc-card-select">
                                <Checkbox
                                  checked={selectedDocumentIds.includes(document.document_id)}
                                  onChange={(event) =>
                                    setSelectedDocumentIds((current) =>
                                      event.target.checked
                                        ? [...current, document.document_id]
                                        : current.filter((item) => item !== document.document_id)
                                    )
                                  }
                                />
                              </div>
                              <button
                                type="button"
                                className="graph-doc-card-body"
                                onClick={() =>
                                  navigateTo("/detail/knowlege", document.library_id, null, {
                                    documentId: document.document_id,
                                  })
                                }
                              >
                                <div className="graph-doc-card-top">
                                  <Text strong>{document.title}</Text>
                                  <Space size={8}>
                                    {document.duplicate_in_target ? (
                                      <span className="graph-duplicate-badge">可能重复</span>
                                    ) : null}
                                    <span className="stat-pill">{document.matched_chunk_count} 命中</span>
                                  </Space>
                                </div>
                                <Text className="graph-doc-meta" type="secondary">
                                  {document.library_name} · {document.chunk_count} chunks
                                </Text>
                                <Paragraph className="graph-doc-preview" ellipsis={{ rows: 3 }}>
                                  {document.preview || "暂无预览内容"}
                                </Paragraph>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前主题下暂无可克隆文献" />
                    )}
                  </div>
                  <div ref={clonePanelRef} className="graph-clone-panel">
                    <Text className="graph-related-title">克隆到我的知识库</Text>
                    <Select
                      size="large"
                      value={selectedLibraryId ?? undefined}
                      onChange={(value) => setSelectedLibraryId(value)}
                      placeholder="选择一个目标知识库"
                      options={libraries.map((library) => ({
                        value: library.id,
                        label: `${library.name} · ${library.index_model}`,
                      }))}
                    />
                    {topicPackage?.duplicate_count ? (
                      <Alert
                        type="info"
                        showIcon
                        message={`当前文献包中有 ${topicPackage.duplicate_count} 篇标题可能重复`}
                      />
                    ) : null}
                    <div className="graph-clone-strategy">
                      <Text className="graph-clone-strategy-label">重复处理</Text>
                      <Radio.Group
                        value={cloneStrategy}
                        onChange={(event) => setCloneStrategy(event.target.value as GraphCloneStrategy)}
                      >
                        <Radio.Button value="skip">跳过重复</Radio.Button>
                        <Radio.Button value="duplicate">保留副本</Radio.Button>
                      </Radio.Group>
                    </div>
                    <Button
                      className="primary-cta graph-clone-button"
                      type="primary"
                      block
                      loading={previewLoading}
                      disabled={!selectedLibraryId || selectedDocumentIds.length === 0}
                      onClick={() => {
                        void handleOpenClonePreview();
                      }}
                    >
                      克隆已选文献 ({selectedDocumentIds.length})
                    </Button>
                  </div>
                </div>
              ) : (
                <Empty description="点击图谱中的主题节点查看详情" />
              )}
            </aside>
          </div>
        </Content>
      </Layout>
      <Modal
        open={clonePreviewOpen}
        title="确认克隆文献包"
        onCancel={() => {
          if (cloneLoading) {
            return;
          }
          setClonePreviewOpen(false);
        }}
        onOk={() => void handleCloneTopicPackage()}
        okText="确认克隆"
        cancelText="取消"
        confirmLoading={cloneLoading}
        destroyOnHidden
      >
        {clonePreview ? (
          <div className="graph-clone-preview">
            <div className="graph-clone-preview-grid">
              <div className="graph-clone-preview-stat">
                <Text type="secondary">已选文献</Text>
                <Title level={3}>{clonePreview.selected_document_count}</Title>
              </div>
              <div className="graph-clone-preview-stat">
                <Text type="secondary">预计新增文献</Text>
                <Title level={3}>{clonePreview.estimated_new_document_count}</Title>
              </div>
              <div className="graph-clone-preview-stat">
                <Text type="secondary">预计新增 Chunks</Text>
                <Title level={3}>{clonePreview.estimated_new_chunk_count}</Title>
              </div>
              <div className="graph-clone-preview-stat">
                <Text type="secondary">疑似重复</Text>
                <Title level={3}>{clonePreview.duplicate_document_count}</Title>
              </div>
            </div>
            <Alert
              type="info"
              showIcon
              message={
                cloneStrategy === "skip"
                  ? `当前策略为“跳过重复”，预计跳过 ${clonePreview.skipped_document_count} 篇。`
                  : `当前策略为“保留副本”，重复文献会以“标题-克隆”形式导入。`
              }
            />
          </div>
        ) : (
          <div className="graph-package-loading">
            <Spin />
          </div>
        )}
      </Modal>
    </Layout>
  );
}

function AppContent() {
  const [route, setRoute] = useState<RouteState>(getRoute());
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    const handlePopState = () => setRoute(getRoute());
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    const token = window.localStorage.getItem(AUTH_TOKEN_KEY);
    if (!token) {
      setCurrentUser(null);
      setAuthChecked(true);
      return;
    }

    void (async () => {
      try {
        const user = await apiRequest<UserProfile>("/api/auth/me");
        setCurrentUser(user);
      } catch {
        window.localStorage.removeItem(AUTH_TOKEN_KEY);
        setCurrentUser(null);
      } finally {
        setAuthChecked(true);
      }
    })();
  }, []);

  useEffect(() => {
    if (!authChecked) {
      return;
    }
    const protectedPath =
      route.path === "/list/app" ||
      route.path === "/list/knowlege" ||
      route.path === "/list/chat" ||
      route.path === "/detail/knowlege" ||
      route.path === "/graph/public";
    if (protectedPath && !currentUser) {
      navigateToSimple("/login");
    }
  }, [authChecked, currentUser, route.path]);

  async function handleLogout() {
    try {
      await apiRequest<void>("/api/auth/logout", {
        method: "POST",
      });
    } catch {
      // ignore logout request errors and clear local state anyway
    } finally {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
      setCurrentUser(null);
      navigateToSimple("/login");
    }
  }

  if (!authChecked) {
    return (
      <Layout className="landing-shell">
        <Content className="landing-content">
          <Spin size="large" />
        </Content>
      </Layout>
    );
  }

  if (route.path === "/login") {
    return (
      <AuthPage
        mode="login"
        onSuccess={(payload) => {
          window.localStorage.setItem(AUTH_TOKEN_KEY, payload.access_token);
          setCurrentUser(payload.user);
          navigateToSimple("/list/app");
        }}
      />
    );
  }

  if (route.path === "/register") {
    return (
      <AuthPage
        mode="register"
        onSuccess={(payload) => {
          window.localStorage.setItem(AUTH_TOKEN_KEY, payload.access_token);
          setCurrentUser(payload.user);
          navigateToSimple("/list/app");
        }}
      />
    );
  }

  if (route.path === "/list/app") {
    return <ListPage activeNav="apps" username={currentUser?.username ?? ""} onLogout={() => void handleLogout()} />;
  }
  if (route.path === "/list/chat") {
    return <ChatPage appId={route.appId} conversationId={route.conversationId} username={currentUser?.username ?? ""} onLogout={() => void handleLogout()} />;
  }
  if (route.path === "/graph/public") {
    return <PublicGraphPage username={currentUser?.username ?? ""} onLogout={() => void handleLogout()} />;
  }
  if (route.path === "/list/knowlege") {
    return <ListPage activeNav="knowledge" username={currentUser?.username ?? ""} onLogout={() => void handleLogout()} />;
  }
  if (route.path === "/detail/knowlege") {
    return (
      <DetailPage
        datasetId={route.datasetId}
        label={route.label}
        documentId={route.documentId}
        highlightChunkId={route.highlightChunkId}
        username={currentUser?.username ?? ""}
        onLogout={() => void handleLogout()}
      />
    );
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
