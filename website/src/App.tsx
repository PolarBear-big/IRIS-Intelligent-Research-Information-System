import {
  BookOutlined,
  DeleteOutlined,
  EditOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
  PlusOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  Col,
  Empty,
  Form,
  Input,
  Layout,
  List,
  Popconfirm,
  Radio,
  Row,
  Space,
  Spin,
  Statistic,
  Tag,
  Typography,
} from "antd";
import { ChangeEvent, useEffect, useState } from "react";

const { Header, Content } = Layout;
const { Title, Paragraph, Text } = Typography;
const { TextArea } = Input;

type ChunkLabel = "source" | "note";
type SourceFormat = "manual" | "markdown";

type LibrarySummary = {
  id: number;
  name: string;
  description: string;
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
  created_at: string;
  chunk_count: number;
};

type ChunkRecord = {
  id: number;
  chunk_index: number;
  label: ChunkLabel;
  content: string;
  created_at: string;
};

type LibraryDetail = LibrarySummary & {
  documents: DocumentSummary[];
};

type DocumentDetail = DocumentSummary & {
  content: string;
  chunks: ChunkRecord[];
};

type LibraryFormValues = {
  name: string;
  description: string;
};

type DocumentFormValues = {
  title: string;
  label: ChunkLabel;
  source_format: SourceFormat;
  content: string;
};

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";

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

function formatDate(value: string): string {
  return new Date(value).toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function stripMarkdownExtension(filename: string): string {
  return filename.replace(/\.md$/i, "");
}

function AppContent() {
  const { message } = AntdApp.useApp();
  const [libraries, setLibraries] = useState<LibrarySummary[]>([]);
  const [librariesLoading, setLibrariesLoading] = useState(true);
  const [selectedLibraryId, setSelectedLibraryId] = useState<number | null>(null);
  const [selectedLibrary, setSelectedLibrary] = useState<LibraryDetail | null>(null);
  const [selectedDocument, setSelectedDocument] = useState<DocumentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [documentLoading, setDocumentLoading] = useState(false);
  const [submittingLibrary, setSubmittingLibrary] = useState(false);
  const [submittingDocument, setSubmittingDocument] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [importingMarkdown, setImportingMarkdown] = useState(false);
  const [libraryForm] = Form.useForm<LibraryFormValues>();
  const [documentForm] = Form.useForm<DocumentFormValues>();

  async function loadLibraries(preserveSelection = true) {
    setLibrariesLoading(true);
    setPageError(null);
    try {
      const items = await apiRequest<LibrarySummary[]>("/api/libraries");
      setLibraries(items);

      if (items.length === 0) {
        setSelectedLibraryId(null);
        setSelectedLibrary(null);
        setSelectedDocument(null);
        return;
      }

      if (preserveSelection && selectedLibraryId !== null) {
        const stillExists = items.some((item) => item.id === selectedLibraryId);
        if (stillExists) {
          return;
        }
      }

      setSelectedLibraryId(items[0].id);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "无法加载知识库列表");
    } finally {
      setLibrariesLoading(false);
    }
  }

  async function loadLibraryDetail(libraryId: number) {
    setDetailLoading(true);
    setSelectedDocument(null);
    try {
      const detail = await apiRequest<LibraryDetail>(`/api/libraries/${libraryId}`);
      setSelectedLibrary(detail);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "无法加载知识库详情");
    } finally {
      setDetailLoading(false);
    }
  }

  async function loadDocumentDetail(libraryId: number, documentId: number) {
    setDocumentLoading(true);
    try {
      const detail = await apiRequest<DocumentDetail>(
        `/api/libraries/${libraryId}/documents/${documentId}`
      );
      setSelectedDocument(detail);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "无法加载文档详情");
    } finally {
      setDocumentLoading(false);
    }
  }

  useEffect(() => {
    void loadLibraries(false);
  }, []);

  useEffect(() => {
    if (selectedLibraryId === null) {
      setSelectedLibrary(null);
      setSelectedDocument(null);
      libraryForm.resetFields();
      return;
    }
    void loadLibraryDetail(selectedLibraryId);
  }, [selectedLibraryId, libraryForm]);

  useEffect(() => {
    if (selectedLibrary) {
      libraryForm.setFieldsValue({
        name: selectedLibrary.name,
        description: selectedLibrary.description,
      });
    }
  }, [selectedLibrary, libraryForm]);

  useEffect(() => {
    if (selectedDocument) {
      documentForm.setFieldsValue({
        title: selectedDocument.title,
        label: selectedDocument.source_type,
        source_format: selectedDocument.source_format,
        content: selectedDocument.content,
      });
      return;
    }

    documentForm.resetFields();
    documentForm.setFieldsValue({ label: "source", source_format: "manual" });
  }, [selectedDocument, documentForm]);

  async function handleMarkdownFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) {
      return;
    }

    setImportingMarkdown(true);
    try {
      const content = await file.text();
      documentForm.setFieldsValue({
        title: stripMarkdownExtension(file.name),
        label: "source",
        source_format: "markdown",
        content,
      });
      setSelectedDocument(null);
      message.success(`已载入 Markdown 文件 ${file.name}`);
    } catch {
      message.error("读取 Markdown 文件失败");
    } finally {
      setImportingMarkdown(false);
    }
  }

  async function handleCreateLibrary(values: LibraryFormValues) {
    setSubmittingLibrary(true);
    try {
      const created = await apiRequest<LibrarySummary>("/api/libraries", {
        method: "POST",
        body: JSON.stringify(values),
      });
      message.success(`知识库 ${created.name} 已创建`);
      await loadLibraries(false);
      setSelectedLibraryId(created.id);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "创建知识库失败");
    } finally {
      setSubmittingLibrary(false);
    }
  }

  async function handleSaveLibrary(values: LibraryFormValues) {
    if (selectedLibraryId === null) {
      await handleCreateLibrary(values);
      return;
    }

    setSubmittingLibrary(true);
    try {
      const updated = await apiRequest<LibrarySummary>(`/api/libraries/${selectedLibraryId}`, {
        method: "PUT",
        body: JSON.stringify(values),
      });
      message.success(`知识库 ${updated.name} 已更新`);
      await loadLibraries();
      await loadLibraryDetail(updated.id);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "更新知识库失败");
    } finally {
      setSubmittingLibrary(false);
    }
  }

  async function handleDeleteLibrary() {
    if (selectedLibraryId === null) {
      return;
    }

    try {
      await apiRequest<void>(`/api/libraries/${selectedLibraryId}`, {
        method: "DELETE",
      });
      message.success("知识库已删除");
      await loadLibraries(false);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "删除知识库失败");
    }
  }

  async function handleCreateDocument(values: DocumentFormValues) {
    if (selectedLibraryId === null) {
      message.warning("请先创建或选择知识库");
      return;
    }

    setSubmittingDocument(true);
    try {
      const created = await apiRequest<DocumentDetail>(
        `/api/libraries/${selectedLibraryId}/documents`,
        {
          method: "POST",
          body: JSON.stringify(values),
        }
      );
      message.success(`文档 ${created.title} 已导入`);
      await loadLibraries();
      await loadLibraryDetail(selectedLibraryId);
      setSelectedDocument(created);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "导入文档失败");
    } finally {
      setSubmittingDocument(false);
    }
  }

  async function handleSaveDocument(values: DocumentFormValues) {
    if (selectedLibraryId === null) {
      message.warning("请先创建或选择知识库");
      return;
    }

    if (selectedDocument === null) {
      await handleCreateDocument(values);
      return;
    }

    setSubmittingDocument(true);
    try {
      const updated = await apiRequest<DocumentDetail>(
        `/api/libraries/${selectedLibraryId}/documents/${selectedDocument.id}`,
        {
          method: "PUT",
          body: JSON.stringify(values),
        }
      );
      message.success(`文档 ${updated.title} 已更新`);
      await loadLibraries();
      await loadLibraryDetail(selectedLibraryId);
      setSelectedDocument(updated);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "更新文档失败");
    } finally {
      setSubmittingDocument(false);
    }
  }

  async function handleDeleteDocument() {
    if (selectedLibraryId === null || selectedDocument === null) {
      return;
    }

    try {
      await apiRequest<void>(
        `/api/libraries/${selectedLibraryId}/documents/${selectedDocument.id}`,
        { method: "DELETE" }
      );
      message.success("文档已删除");
      setSelectedDocument(null);
      await loadLibraries();
      await loadLibraryDetail(selectedLibraryId);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "删除文档失败");
    }
  }

  const selectedLibrarySummary = libraries.find((item) => item.id === selectedLibraryId) ?? null;

  return (
    <Layout className="app-shell">
      <Header className="app-header">
        <div>
          <div className="brand">IRIS</div>
          <Text className="brand-subtitle">Knowledge Base Workspace</Text>
        </div>
        <Space>
          <Tag color="gold">FastAPI + React</Tag>
          <Button icon={<ReloadOutlined />} onClick={() => void loadLibraries()}>
            刷新
          </Button>
        </Space>
      </Header>
      <Content className="app-content">
        <section className="hero">
          <Tag color="cyan">知识库最小闭环</Tag>
          <Title className="hero-title">先把文献知识库跑通，再叠加 RAG 与图谱能力</Title>
          <Paragraph className="hero-text">
            当前版本支持知识库创建、编辑、删除、文档录入、自动分块和 chunk 明细查看。
          </Paragraph>
        </section>

        {pageError ? (
          <Alert
            className="page-alert"
            type="error"
            showIcon
            message="接口请求失败"
            description={pageError}
          />
        ) : null}

        <Row gutter={[16, 16]} align="stretch">
          <Col xs={24} lg={7}>
            <Card
              className="panel-card"
              title={
                <Space>
                  <FolderOpenOutlined />
                  <span>知识库列表</span>
                </Space>
              }
              extra={<Text type="secondary">{libraries.length} 个</Text>}
            >
              {librariesLoading ? (
                <div className="center-box">
                  <Spin />
                </div>
              ) : libraries.length === 0 ? (
                <Empty description="还没有知识库" />
              ) : (
                <List
                  dataSource={libraries}
                  renderItem={(item) => {
                    const active = item.id === selectedLibraryId;
                    return (
                      <List.Item
                        className={active ? "library-item active" : "library-item"}
                        onClick={() => setSelectedLibraryId(item.id)}
                      >
                        <Space direction="vertical" size={4} className="library-meta">
                          <Text strong>{item.name}</Text>
                          <Text type="secondary">{item.description || "暂无描述"}</Text>
                          <Space wrap size={[8, 8]}>
                            <Tag color="blue">{item.document_count} 文档</Tag>
                            <Tag color="geekblue">{item.chunk_count} chunks</Tag>
                          </Space>
                        </Space>
                      </List.Item>
                    );
                  }}
                />
              )}
            </Card>

            <Card
              className="panel-card"
              title={
                <Space>
                  {selectedLibrary ? <EditOutlined /> : <PlusOutlined />}
                  <span>{selectedLibrary ? "编辑知识库" : "创建知识库"}</span>
                </Space>
              }
              extra={
                selectedLibrary ? (
                  <Popconfirm
                    title="删除当前知识库？"
                    description="该操作会级联删除文档和 chunks。"
                    okText="删除"
                    cancelText="取消"
                    onConfirm={() => void handleDeleteLibrary()}
                  >
                    <Button danger icon={<DeleteOutlined />}>
                      删除
                    </Button>
                  </Popconfirm>
                ) : null
              }
            >
              <Form
                form={libraryForm}
                layout="vertical"
                initialValues={{ name: "", description: "" }}
                onFinish={(values) => void handleSaveLibrary(values)}
              >
                <Form.Item label="名称" name="name" rules={[{ required: true, message: "请输入名称" }]}>
                  <Input placeholder="例如：多模态检索" />
                </Form.Item>
                <Form.Item label="描述" name="description">
                  <TextArea rows={3} placeholder="说明知识库适用课题或场景" />
                </Form.Item>
                <Space.Compact block>
                  <Button type="primary" htmlType="submit" loading={submittingLibrary}>
                    {selectedLibrary ? "保存知识库" : "新建知识库"}
                  </Button>
                  <Button
                    onClick={() => {
                      setSelectedLibraryId(null);
                      setSelectedLibrary(null);
                      setSelectedDocument(null);
                      libraryForm.resetFields();
                    }}
                  >
                    新建模式
                  </Button>
                </Space.Compact>
              </Form>
            </Card>
          </Col>

          <Col xs={24} lg={9}>
            <Card
              className="panel-card"
              title={
                <Space>
                  <BookOutlined />
                  <span>知识库概览</span>
                </Space>
              }
            >
              {detailLoading ? (
                <div className="center-box">
                  <Spin />
                </div>
              ) : selectedLibrary ? (
                <Space direction="vertical" size="large" className="full-width">
                  <div>
                    <Title level={3}>{selectedLibrary.name}</Title>
                    <Paragraph>{selectedLibrary.description || "暂无描述"}</Paragraph>
                    <Text type="secondary">创建时间：{formatDate(selectedLibrary.created_at)}</Text>
                  </div>

                  <Row gutter={16}>
                    <Col span={12}>
                      <Statistic title="文档数" value={selectedLibrary.document_count} />
                    </Col>
                    <Col span={12}>
                      <Statistic title="Chunk 数" value={selectedLibrary.chunk_count} />
                    </Col>
                  </Row>

                  <div>
                    <Text strong>文档清单</Text>
                    {selectedLibrary.documents.length === 0 ? (
                      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无文档" />
                    ) : (
                      <List
                        dataSource={selectedLibrary.documents}
                        renderItem={(item) => (
                          <List.Item
                            className={
                              item.id === selectedDocument?.id ? "document-item active" : "document-item"
                            }
                            onClick={() => void loadDocumentDetail(item.library_id, item.id)}
                          >
                            <Space direction="vertical" size={4} className="full-width">
                              <Space wrap>
                                <Text strong>{item.title}</Text>
                                <Tag color={item.source_type === "source" ? "green" : "orange"}>
                                  {item.source_type}
                                </Tag>
                              </Space>
                              <Space wrap size={[8, 8]}>
                                <Tag>{item.chunk_count} chunks</Tag>
                                <Text type="secondary">{formatDate(item.created_at)}</Text>
                              </Space>
                            </Space>
                          </List.Item>
                        )}
                      />
                    )}
                  </div>
                </Space>
              ) : (
                <Empty description="请选择或创建知识库" />
              )}
            </Card>

            <Card
              className="panel-card"
              title={
                <Space>
                  {selectedDocument ? <EditOutlined /> : <PlusOutlined />}
                  <span>{selectedDocument ? "编辑文档" : "录入文档"}</span>
                </Space>
              }
              extra={
                selectedDocument ? (
                  <Popconfirm
                    title="删除当前文档？"
                    description="删除后会同步清空它的 chunks。"
                    okText="删除"
                    cancelText="取消"
                    onConfirm={() => void handleDeleteDocument()}
                  >
                    <Button danger icon={<DeleteOutlined />}>
                      删除
                    </Button>
                  </Popconfirm>
                ) : null
              }
            >
              <Form
                form={documentForm}
                layout="vertical"
                initialValues={{ title: "", label: "source", source_format: "manual", content: "" }}
                onFinish={(values) => void handleSaveDocument(values)}
              >
                <Form.Item label="标题" name="title" rules={[{ required: true, message: "请输入标题" }]}>
                  <Input placeholder="例如：RAG Survey 2024" />
                </Form.Item>
                <Form.Item label="标签" name="label">
                  <Radio.Group
                    options={[
                      { label: "Source 原文", value: "source" },
                      { label: "Note 笔记", value: "note" },
                    ]}
                    optionType="button"
                    buttonStyle="solid"
                  />
                </Form.Item>
                <Form.Item label="导入来源" name="source_format">
                  <Radio.Group
                    options={[
                      { label: "手动录入", value: "manual" },
                      { label: "Markdown", value: "markdown" },
                    ]}
                    optionType="button"
                    buttonStyle="solid"
                  />
                </Form.Item>
                <Form.Item
                  label="内容"
                  name="content"
                  rules={[{ required: true, message: "请输入文档内容" }]}
                >
                  <TextArea
                    rows={10}
                    placeholder="当前按空行自动切分 chunk。后续可替换为 PDF/Markdown 导入与更细粒度切片。"
                  />
                </Form.Item>
                <Button
                  type="primary"
                  htmlType="submit"
                  loading={submittingDocument}
                  disabled={selectedLibraryId === null}
                  block
                >
                  {selectedDocument ? "保存文档" : "导入到当前知识库"}
                </Button>
                <Button className="secondary-action" block loading={importingMarkdown}>
                  <label className="file-button-label">
                    导入 Markdown 文件
                    <input
                      className="file-input"
                      type="file"
                      accept=".md,text/markdown"
                      onChange={(event) => void handleMarkdownFileChange(event)}
                    />
                  </label>
                </Button>
                <Button
                  className="secondary-action"
                  disabled={selectedLibraryId === null}
                  block
                  onClick={() => {
                    setSelectedDocument(null);
                    documentForm.resetFields();
                    documentForm.setFieldsValue({ label: "source", source_format: "manual" });
                  }}
                >
                  新建文档
                </Button>
              </Form>
            </Card>
          </Col>

          <Col xs={24} lg={8}>
            <Card
              className="panel-card"
              title={
                <Space>
                  <FileTextOutlined />
                  <span>文档与 Chunk 详情</span>
                </Space>
              }
            >
              {documentLoading ? (
                <div className="center-box">
                  <Spin />
                </div>
              ) : selectedDocument ? (
                <Space direction="vertical" size="large" className="full-width">
                  <div>
                    <Space wrap>
                      <Title level={4}>{selectedDocument.title}</Title>
                      <Tag color={selectedDocument.source_type === "source" ? "green" : "orange"}>
                        {selectedDocument.source_type}
                      </Tag>
                      <Tag>{selectedDocument.source_format}</Tag>
                    </Space>
                    <Paragraph className="document-preview">{selectedDocument.content}</Paragraph>
                  </div>

                  <List
                    header={<Text strong>切片结果</Text>}
                    dataSource={selectedDocument.chunks}
                    renderItem={(item) => (
                      <List.Item className="chunk-item">
                        <Space direction="vertical" size={6} className="full-width">
                          <Space wrap>
                            <Tag color={item.label === "source" ? "green" : "orange"}>
                              {item.label}
                            </Tag>
                            <Tag>Chunk #{item.chunk_index}</Tag>
                          </Space>
                          <Paragraph className="chunk-content">{item.content}</Paragraph>
                        </Space>
                      </List.Item>
                    )}
                  />
                </Space>
              ) : selectedLibrarySummary ? (
                <Empty description={`知识库「${selectedLibrarySummary.name}」中尚未选择文档`} />
              ) : (
                <Empty description="暂无文档详情" />
              )}
            </Card>
          </Col>
        </Row>
      </Content>
    </Layout>
  );
}

export default function App() {
  return (
    <AntdApp>
      <AppContent />
    </AntdApp>
  );
}
