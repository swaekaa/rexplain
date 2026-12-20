<div align="center">
  <img src="./frontend/public/logo.png" width="100" alt="RExplain Logo" />
  <h1>RExplain</h1>
  <p><em>Codebase Intelligence for Any GitHub Repository</em></p>

  [![Live App](https://img.shields.io/badge/Live-rexplain.vercel.app-060f30?style=flat&logo=vercel)](https://rexplain.vercel.app)
  [![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat&logo=python&logoColor=white)]()
  [![FastAPI](https://img.shields.io/badge/FastAPI-0.135-009688?style=flat&logo=fastapi&logoColor=white)]()
  [![React](https://img.shields.io/badge/React-19-61DAFB?style=flat&logo=react&logoColor=black)]()
  [![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Cached%20RAG-336791?style=flat&logo=postgresql&logoColor=white)]()
</div>

---

## See it in Action

### Main Landing Experience
<div align="center">
  <img src="./docs/assets/landing.gif" alt="RExplain Landing Page" width="100%" />
</div>

### Running a Repository Walkthrough
<div align="center">
  <img src="./docs/assets/repo_walkthrough.gif" alt="RExplain Running a Repository" width="100%" />
</div>

**[Try RExplain live at rexplain.vercel.app](https://rexplain.vercel.app)**

---

## What Is RExplain?

Jumping into an unfamiliar repository usually means opening twenty browser tabs, hunting through nested folders, and guessing which service actually talks to the database.

RExplain takes any public GitHub URL and turns it into a visual workspace in seconds. It scans the file tree, detects frameworks and databases across monorepos, maps out API endpoints, draws an interactive layer diagram, and lets you chat with a repository-aware AI assistant that remembers your thread across refreshes and sessions.

### The Foundational Principle

> **"Static analysis inspects the facts. Grounded AI explains the rest."**

Instead of stuffing an entire repo blindly into an LLM prompt or cloning 200 MB of assets on every click, RExplain gathers real structural evidence first (manifests, folder depth, API decorators, database schemas, and commit metadata) and grounds every conversation on top of verified code chunks.

---

## System Architecture

We split RExplain into an interactive visual workspace on the frontend and a metadata-first analysis and RAG pipeline on the backend, backed by PostgreSQL for instant reloads and persistent chat threads.

### Component Block Diagram

```mermaid
graph TD
    subgraph Frontend ["RExplain React Workspace (Snow Glass UI)"]
        Hero["Landing Hero, Light/Dark Ripple & 3D Cards"]
        Stats["2x2 KPI Grid, Charts, README & File Modal"]
        Diagram["React Flow System Diagram"]
        Sidebar["Workspace Sidebar & Thread Dock"]
        Chat["Assistant Core (Streaming SSE Chat)"]
    end

    subgraph Backend ["FastAPI Backend Core"]
        API["REST & SSE Routes"]
        GH["GitHub Fetcher (Tree API + Raw Files + Clone Fallback)"]
        Intel["Framework, Route & Folder Intelligence"]
        Graph["Layer Graph Builder"]
        RAG["RAG Retriever + Azure GPT-4.1-mini"]
        Mem["Conversation Context Loader"]
    end

    subgraph External ["External Services & Persistence"]
        GitHub["GitHub API & Raw Content"]
        DB[("PostgreSQL (repo_cache + users/threads/messages)")]
    end

    Hero -->|POST /analyze/| API
    API -->|Check Commit SHA| DB
    API -->|Fetch Tree & Manifests| GH
    GH <--> GitHub
    GH --> Intel
    Intel --> Graph
    Graph --> Diagram
    Intel --> Stats

    Chat -->|GET /chat/stream + thread_id| API
    API --> Mem
    Mem <-->|Bounded History Window| DB
    API --> RAG
    RAG -->|History + Retrieved Chunks| Chat
    Sidebar <-->|Threads & Repo History| DB
```

### Analysis & Follow-Up Chat Sequence

Here is what happens under the hood when you paste a repo URL, inspect files, and ask follow-up questions inside a thread.

```mermaid
sequenceDiagram
    participant User as Developer
    participant UI as React Frontend
    participant API as FastAPI Backend
    participant DB as PostgreSQL
    participant GH as GitHub / git ls-remote
    participant LLM as GPT-4.1-mini (Azure)

    User->>UI: Paste GitHub URL
    UI->>API: POST /analyze/
    API->>GH: Fetch latest HEAD commit SHA
    GH-->>API: Commit SHA
    API->>DB: Probe repo_cache by URL + SHA

    alt Cache Hit (Unchanged Commit)
        DB-->>API: Saved analysis + RAG embeddings
        API-->>UI: Instant workspace payload (~2-3s)
    else Cache Miss or New Commit
        API->>GH: Trees API + parallel raw manifests/routes (clone fallback if needed)
        API->>API: Detect stacks, routes, interactive tiers & RAG vectors
        API->>DB: Save analysis + embeddings + chunks
        API-->>UI: Full workspace payload
    end

    User->>UI: Ask follow-up question in active thread
    UI->>API: GET /chat/stream (Authorization + thread_id + question)
    API->>DB: Load recent chronological turns (ownership + repo verified)
    API->>API: Query RAG chunks using follow-up-aware retrieval
    API->>LLM: System prompt + prior turns + chunks + current question
    LLM-->>UI: Stream tokens + sources + confidence via SSE
    UI->>API: POST /threads/{thread_id}/sync (persist turn)
```

---

## Visual Walkthrough

### 1. Dithered Light & Dark Themes + Interactive Capabilities
![RExplain Dark Landing Hero](./docs/assets/landing_hero.png)

![RExplain Light Landing Hero](./docs/assets/landing_light.png)

![RExplain Capabilities Overview](./docs/assets/capabilities.png)

The landing experience pairs custom dithered dark and light backdrops with a circular View Transition ripple toggle, frosted capability panels, and 3D tilt cards.

### 2. Live Repository Transfer Loader
![RExplain GitHub Transfer Loader](./docs/assets/loading_state.png)

While scanning a repository, an Among Us inspired transfer progress card streams file packets from GitHub into RExplain alongside live file count and time telemetry.

### 3. Full Workspace: 2x2 KPI Dashboard, Commit Activity & File Distribution
![RExplain Analysis Overview](./docs/assets/analysis_overview.png)

Inspect your repository file counts, detected tech stack across a clean 2x2 Snow grid (frontend, backend, database, and scan count), commit activity, extension distribution bars with pill counts, floating navigation capsules, and a rendered GitHub README viewer.

### 4. Interactive Architecture Diagram, API Surface & Entry Points
![RExplain System Diagram](./docs/assets/system_diagram.png)

![RExplain API Surface and Entry Points](./docs/assets/api_surface.png)

Every analyzed repo is organized into non-overlapping Frontend, API Routes, Backend, Data/DB, and DevOps tiers powered by React Flow with click-to-inspect source files, extracted HTTP routes, and core entry points.

### 5. Multi-Turn Thread Memory & Grounded Citations
![RExplain Multi-Turn Chat](./docs/assets/chat_followup.png)

Assistant Core streams answers token by token alongside confidence badges and clickable file citations (`repositories.py`, `dependency_parser.py`, `overview.md`). Every thread loads its chronological conversation history cleanly from PostgreSQL, isolated per user, thread, and repository so follow-up questions never lose context after a refresh or re-login.

---

## Core Engines Under the Hood

<div align="center">

| Metadata-First Scanner | Architecture Tier Graph | Isolated Thread RAG |
|:---:|:---:|:---:|
| Reads GitHub Trees API + nested manifests in parallel before falling back to shallow clones | Packs active Frontend, Route, Backend, Data, and Infra columns cleanly with auto-fit zoom | Combines semantic/TF-IDF code chunks with bounded chronological chat turns from Postgres |
| **Zero unnecessary cloning** | **Zero overlapping nodes** | **Zero cross-thread leakage** |

</div>

### Stack & Route Intelligence Highlights
- **Monorepo-Aware Framework & Database Detection**: Parses nested `package.json`, `requirements.txt`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `pom.xml`, `Gemfile`, `schema.prisma`, `docker-compose.yml`, and `.env.example` files across frontend, backend, and DB layers (React, Next.js, Vue, Svelte, FastAPI, Django, Flask, Express, NestJS, Hono, Socket.io, Gin, PostgreSQL, Supabase, Prisma, Drizzle, MongoDB, Firebase, Redis, SQLAlchemy, SQLite).
- **Multi-Framework API Route Extraction**: Extracts endpoints across FastAPI (`APIRouter` prefixes included), Flask, Django URLs, Express/Fastify/Hono routers, Next.js App Router (`app/api/**/route.ts`) & Pages Router, and Go HTTP routers.
- **Rate-Limit & Auth Fallback**: Retries unauthenticated automatically if a `GITHUB_TOKEN` returns `401`, and falls back to `git ls-remote HEAD` for cache validation so repeat repo opens stay fast even under GitHub REST API rate limits.

---

## Problem Statement

Reading an unfamiliar repository in your browser is slow:
- How do you quickly tell what frontend, backend, and database a monorepo actually uses?
- How do you map API endpoints, entry points, and folder responsibilities without cloning gigabytes of history?
- How do you visualize system layers cleanly instead of squinting at crowded static PNG graphs?
- How do you ask follow-up questions like *"Where is auth handled?"* -> *"Which file in that layer handles OAuth?"* without the AI forgetting what you just asked?

**RExplain brings all of that into a single workspace.**

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| **Backend** | Python 3.11+ · FastAPI · Uvicorn |
| **Database & Cache** | PostgreSQL · SQLAlchemy 2 · `psycopg[binary]` / `psycopg2-binary` |
| **Auth** | Google OAuth 2.0 (`google-auth`) · JWT (`python-jose`) |
| **AI & Retrieval** | Azure OpenAI (`gpt-4.1-mini`) · `SentenceTransformers` / HF API + TF-IDF Fallback |
| **Analysis & Graphs** | GitHub Trees & Raw APIs · `git ls-remote` fallback · NetworkX · Graphviz |
| **Frontend** | React 19 · TailwindCSS · React Flow (`@xyflow/react`) · Recharts · `react-markdown` |
| **Deployment** | Vercel (Frontend) · Render Docker (Backend) |

---

## Quick Start

### Option A: Docker (Backend Container)

```bash
git clone https://github.com/swaekaa/rexplain.git
cd rexplain

cp .env.example .env
# Fill in AZURE_OPENAI_API_KEY, DATABASE_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, JWT_SECRET

docker build -t rexplain-api ./backend
docker run --env-file .env -p 8000:10000 rexplain-api
```

### Option B: Local Development (Backend + Frontend)

**1. Configure Environment Variables**
```bash
git clone https://github.com/swaekaa/rexplain.git
cd rexplain
cp .env.example .env
```
Update `.env` at the repo root with your keys (see [`GOOGLE_OAUTH_SETUP.md`](GOOGLE_OAUTH_SETUP.md) for Google Cloud Console setup), and create `frontend/.env`:
```env
REACT_APP_API_URL=http://localhost:8000
```

**2. Start the Backend**
```bash
cd backend
python -m venv venv
venv\Scripts\activate          # Windows
# source venv/bin/activate     # macOS / Linux

pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**Verify health and DB readiness:**
```bash
curl http://127.0.0.1:8000/health
# {"status":"ok","db_url_set":true,"cache_db":true,"user_db":true,"db_error":null}
```

**3. Start the Frontend**
In a second terminal:
```bash
cd frontend
npm install
npm start
```
Open `http://localhost:3000` in your browser.

---

## Running Tests

Verify thread memory ordering, bounded context windows, and cross-user / cross-repo isolation:

```bash
python -m unittest discover -s backend/tests -v
```

Verify production frontend build:

```bash
cd frontend
CI=true npm run build
```

---

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Health probe plus PostgreSQL cache and user DB readiness |
| `POST` | `/analyze/` | Run (or restore from cache) repository scan, stack detection, routes, diagram, and RAG store |
| `POST` | `/chat/` | Ask a repository question with optional `thread_id` conversation context |
| `GET` | `/chat/stream` | SSE streaming Q&A with optional authenticated `thread_id` history |
| `POST` | `/files/content` | Fetch file preview content via `raw.githubusercontent.com` with Contents API fallback |
| `GET` | `/auth/google` | Redirect to Google OAuth consent screen |
| `GET` | `/auth/google/callback` | Exchange OAuth code, upsert user in Postgres, issue JWT |
| `GET` | `/auth/me` | Return authenticated user profile |
| `POST` | `/auth/logout` | Confirm logout on client session |
| `GET` | `/repositories` | List repositories analyzed by the signed-in user |
| `GET` | `/threads` | List conversation threads (optionally filtered by `repo_url`) |
| `POST` | `/threads` | Create a new thread |
| `PATCH` | `/threads/{thread_id}` | Rename a thread |
| `DELETE` | `/threads/{thread_id}` | Delete a thread and cascade-remove its messages |
| `GET` | `/threads/{thread_id}/messages` | Retrieve chronological messages for a thread |
| `POST` | `/threads/{thread_id}/messages` | Persist user turn, query RAG with thread history, and save AI reply |
| `POST` | `/threads/{thread_id}/sync` | Persist completed streaming Q&A turn to PostgreSQL |

---

## Key Project Files

| File / Guide | Description |
|--------------|-------------|
| [`GOOGLE_OAUTH_SETUP.md`](GOOGLE_OAUTH_SETUP.md) | Step-by-step Google Cloud Console OAuth setup for local and Render |
| [`render.yaml`](render.yaml) | Render Web Service and PostgreSQL blueprint |
| [`backend/Dockerfile`](backend/Dockerfile) | Python 3.11 container setup with Graphviz and Git |
| [`backend/app/routes/analyze.py`](backend/app/routes/analyze.py) | Cache probing, GitHub fast path / clone fallback, intelligence & RAG pipeline |
| [`backend/app/services/dependency_parser.py`](backend/app/services/dependency_parser.py) | Unified multi-language & monorepo framework/database detector |
| [`backend/app/services/graph_builder.py`](backend/app/services/graph_builder.py) | Non-overlapping tiered React Flow architecture graph builder |
| [`backend/app/services/conversation_context.py`](backend/app/services/conversation_context.py) | Bounded thread history loader and follow-up retrieval query builder |
| [`backend/tests/test_conversation_memory.py`](backend/tests/test_conversation_memory.py) | Automated unit & API tests for thread memory and isolation |
| [`frontend/src/InteractiveDiagram.jsx`](frontend/src/InteractiveDiagram.jsx) | Interactive React Flow architecture diagram with file inspector |
| [`frontend/src/WorkspaceSidebar.jsx`](frontend/src/WorkspaceSidebar.jsx) | Collapsible frosted sidebar and quick-repo dock |

---

## License

MIT
