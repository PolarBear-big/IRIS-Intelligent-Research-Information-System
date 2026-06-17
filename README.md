# IRIS: Intelligent Research Information System

鸢尾花，一个面向科研场景的可信知识助手。

IRIS 以“知识库 + 应用 + 对话 + 图谱”为核心，围绕科研阅读、文献整理、知识沉淀、研究方向探索四条主线构建。项目强调两件事：

- 回答必须尽量有依据，尽量可追溯
- 用户必须能够直接干预知识，而不是只能被动接受回答

## 项目简介

IRIS 适合以下两类用户：

- 已经积累了一批论文、笔记和专题资料，希望构建个人科研知识库的进阶用户
- 还没有文献积累，希望借助公共知识图谱寻找方向、克隆基础文献包的科研初学者

当前版本已经实现：

- 多知识库管理与向量化检索
- 基于应用的对话编排
- 对话引用回溯与 Chunk 级修正
- 公共知识图谱可视化
- 研究方向推荐与文献包克隆

## 核心功能

### 1. 知识库

- 创建、编辑、删除知识库
- 支持为知识库配置索引模型
- 支持 `Source` / `Note` 双标签文档体系
- 支持以下导入方式：
  - 本地文件导入：`PDF / TXT / MD`
  - 自定义文本导入：手动输入文本并写入 `Note`
- 支持文档启用/停用
- 支持文档删除
- 支持文档展开查看 Chunk
- 支持 Chunk 级编辑与删除

### 2. 文档处理与检索

- PDF 解析基于 `unstructured`
- 文本切分支持三种策略：
  - 固定大小分块
  - 递归分块
  - 语义分块
- 每个知识库独立构建向量索引
- 向量检索基于本地 FAISS
- 当前内置 embedding 模型：
  - `bge-m3`

### 3. 应用

- 创建、编辑、复制、删除应用
- 可配置：
  - 应用名称与描述
  - 开场白
  - 系统提示词
  - 聊天模型提供商
  - 聊天模型
  - API Key
  - Temperature / Max Tokens / Top K
  - 是否启用检索
  - 是否允许检索 Note
  - 是否要求引用
  - 是否允许无命中时泛化回答
  - 关联知识库
- 当前支持的聊天模型提供商：
  - OpenAI
  - DeepSeek
- 支持模型连接测试

### 4. Agent 模式

应用支持多种 Agent 模式，用于不同科研任务场景：

- `general`：通用科研助手
- `paper_reading`：速读论文
- `literature_review`：撰写综述
- `format_rewrite`：格式改写

每种模式都包含：

- 推荐开场白
- 推荐系统提示词
- 推荐检索策略
- 结构化输出模板

### 5. 对话

- 从应用创建会话并进入聊天页
- 用户消息即时入列显示
- 回答支持 Markdown 渲染
- 支持数学公式渲染
- 支持引用序号点击查看 Chunk 内容
- 支持从引用跳转到知识库文档
- 支持直接编辑 / 删除引用对应 Chunk
- 支持基于修正后的 Chunk 重新生成上一条回答
- 支持查看调用链路日志
- 支持将优质回答建议沉淀为 `Note`

### 6. 公共知识图谱

- 基于公开 `Source` 文档的关键词共现构建图谱
- 展示主题节点与主题关系
- 提供：
  - 图谱概览指标
  - 主题分布
  - 知识库贡献
  - 推荐研究方向
- 支持查看主题下的核心文献包
- 支持勾选文献并克隆到个人知识库
- 支持重复文献处理策略：
  - 跳过重复
  - 保留副本

## 典型使用流程

### 路径 A：已有文献积累的用户

1. 创建多个知识库，按专题组织论文与笔记
2. 导入 PDF、TXT、MD，或手动录入自定义文本
3. 为知识库选择 embedding 模型并建立向量索引
4. 创建一个应用，绑定一个或多个知识库
5. 通过 Agent 模式设定用途，例如：
   - 速读论文
   - 撰写综述
   - 格式改写
6. 在聊天中发起提问，结合知识库完成回答
7. 如果引用内容不准确，可以直接编辑或删除 Chunk
8. 重新生成回答，并将有效结论沉淀为 `Note`

### 路径 B：科研初学者

1. 进入公共知识图谱页面
2. 浏览主题分布与推荐研究方向
3. 选择一个感兴趣的主题
4. 查看主题下的核心文献包
5. 选择目标知识库并执行克隆
6. 回到个人知识库，继续进行论文阅读与对话分析

## 技术栈

### 前端

- React 19
- TypeScript
- Vite
- Ant Design 5
- ECharts
- React Markdown
- KaTeX

### 后端

- FastAPI
- Pydantic Settings
- Uvicorn

### 文档处理与向量检索

- unstructured[pdf]
- sentence-transformers
- FAISS
- NumPy
- SQLite

## 当前项目结构

```text
IRIS-Intelligent-Research-Information-System/
├── README.md
├── .env.example
├── start.sh
├── stop.sh
├── logs.sh
├── .tmp/
├── service/
│   ├── pyproject.toml
│   └── app/
│       ├── main.py
│       ├── api/
│       │   └── routes/
│       │       ├── apps.py
│       │       ├── health.py
│       │       └── libraries.py
│       ├── core/
│       │   ├── config.py
│       │   └── database.py
│       ├── domain/
│       │   ├── application.py
│       │   └── knowledge_base.py
│       └── services/
│           ├── applications.py
│           ├── chunking.py
│           ├── document_ingest.py
│           ├── embedding.py
│           ├── knowledge_base.py
│           └── vector_store.py
└── website/
    ├── package.json
    └── src/
        ├── App.tsx
        ├── main.tsx
        └── styles.css
```

## 环境要求

### 基础环境

- Node.js 18+
- npm
- Python 3.11

### 建议环境

- 使用 Conda 管理 Python 环境
- 如果使用 GPU 进行 embedding，建议自行安装匹配版本的 `torch`

## 环境变量

项目根目录提供了 `.env.example`，可按需复制为 `.env` 使用。

主要变量如下：

```env
# Frontend
VITE_API_BASE_URL=

# Backend
APP_NAME=IRIS Service
APP_ENV=development
APP_HOST=0.0.0.0
APP_PORT=8000
APP_CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173

# Storage
SQLITE_PATH=./data/iris.db
VECTOR_INDEX_ROOT=./data/vector_indexes
EMBEDDING_MODEL_ROOT=./models/embeddings
EMBEDDING_DEVICE=auto
```

说明：

- `SQLITE_PATH`：SQLite 数据库文件路径
- `VECTOR_INDEX_ROOT`：FAISS 索引存储目录
- `EMBEDDING_MODEL_ROOT`：本地 embedding 模型根目录
- `EMBEDDING_DEVICE`：可设为 `auto` / `cpu` / `cuda`

## 模型准备

当前后端内置支持：

- `bge-m3`

默认目录映射为：

```text
models/embeddings/BAAI__bge-m3
```

如果目录不存在，后端在进行 embedding 时会报错。

## 安装依赖

### 前端

```bash
cd website
npm install
```

### 后端

```bash
cd service
pip install -e .
```

如果你使用 Conda，例如：

```bash
conda activate IRIS311
cd service
pip install -e .
```

## 启动方式

### 方式一：使用脚本启动

在项目根目录执行：

```bash
./start.sh
```

如果希望同时跟随日志输出：

```bash
./start.sh --follow
```

停止服务：

```bash
./stop.sh
```

查看日志：

```bash
./logs.sh service
./logs.sh website
./logs.sh all
```

### 方式二：手动启动

后端：

```bash
conda activate IRIS311
cd service
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

前端：

```bash
cd website
npm run dev -- --host 0.0.0.0
```

默认访问地址：

- 前端：`http://127.0.0.1:5173`
- 后端：`http://127.0.0.1:8000`

## 路由说明

### 页面路由

- `/` 或 `/index`：首页
- `/list/app`：应用列表
- `/list/knowlege`：知识库列表
- `/detail/knowlege?datasetId=ID`：知识库详情
- `/detail/knowlege?datasetId=ID&label=source`：本地文件导入流程
- `/detail/knowlege?datasetId=ID&label=note`：自定义文本导入流程
- `/list/chat?appId=ID&conversationId=ID`：聊天页
- `/graph/public`：公共知识图谱

### 主要接口分组

- `/api/libraries`：知识库、文档、Chunk、公共图谱
- `/api/apps`：应用、会话、消息、调用链路

## 当前实现边界

以下能力当前已经具备，但仍有边界：

- DOCX 上传入口已开放，但后端尚未真正接入 DOCX 解析
- embedding 模型当前只内置 `bge-m3`
- 向量索引当前为本地 FAISS 文件，不是分布式向量数据库
- 公共知识图谱基于关键词共现构建，适合演示与启发，不等价于严格知识图谱

## 开发说明

如果你修改了前端：

```bash
cd website
npm run build
```

如果你修改了后端：

```bash
python -m compileall service/app
```

## 后续可扩展方向

- 增加更多 embedding 模型
- 接入真正的 DOCX / PPTX / HTML 解析
- 增加文档重建索引流程
- 增加更细粒度的权限与共享机制
- 增加对话结果反哺知识库的自动化策略
- 增加更完整的 Agent 工作流编排
