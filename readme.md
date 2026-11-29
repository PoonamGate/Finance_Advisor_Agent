# FinSight Agent — Agentic AI Financial Advisor & Portfolio Manager

**FinSight Agent** is an **Agentic AI Financial Advisory & Portfolio Management platform** built for **equity analysts, portfolio managers, and active traders**. Rather than being a standalone RAG chatbot, it uses **LangGraph** stateful workflows to orchestrate multiple specialized capabilities—combining **live market data (`yfinance`)**, **Human-in-the-Loop (HITL) portfolio execution**, **daily Zerodha Pulse news ingestion**, **multilingual query routing**, and **Hybrid RAG (Qdrant Cloud Inference + BM25)** as a retrieval subsystem.

> 📄 **Full System Architecture & Overview PDF**: [docs/FinSight_Agent_Architecture.pdf](docs/FinSight_Agent_Architecture.pdf)

---

## Agentic Architecture Overview

The backend (`backend/`) is powered by FastAPI and two LangGraph workflows supported by automated market-news memory:

1. **LangGraph HITL Portfolio Agent (`backend/portfolio_agent.py`, `backend/portfolio_store.py`)**:
   - **Intent & Discovery Routing (`parse_intent` / `discover_from_pulse`)**: Distinguishes specific stock commands (*"Buy Tech Mahindra"*) from open-ended discovery queries (*"Suggest which stocks to buy right now and how much amount?"*), scanning recent Zerodha Pulse catalysts in Qdrant and resolving exact Yahoo Finance tickers via LLM reasoning.
   - **Live Market Data Tool (`fetch_market_data`)**: Fetches real-time prices, 1D/5D momentum, and automatic FX conversion (`USDINR=X`) using `yfinance`.
   - **News Sentiment & Sizing (`analyze_news_and_propose`)**: Combines live quotes, portfolio cash/holdings, and retrieved 5-day Zerodha Pulse news to propose `BUY` (`X` from capital) on positive catalysts or `SELL` (`Y` from existing holdings) on negative catalysts.
   - **Human-in-the-Loop Gate (`human_approval_gate`)**: Pauses graph execution via LangGraph `interrupt()` and `MemorySaver`, allowing the user to **approve**, **reject**, or **override `X`/`Y` amounts**, then resumes via `Command(resume=...)` to atomically update holdings and the audit log.

2. **LangGraph Research & Advisory Workflow (`backend/langgraph_rag.py`)**:
   - Orchestrates `multilingual_node` → `rag_retrieval_node` → `financial_synthesis_node` → `back_translate_node`.
   - Wraps `MultilingualProcessor` (`backend/main.py`) and the multi-stage hybrid retrieval/reasoning subsystem (`backend/engine.py`: `QdrantSearchEngine`, `BM25SearchEngine`, `QueryEngine`, `ReasoningEngine`, `InformationFilter`, `TokenizationDB`, `MarketStorageEconomy`, `CombiningEngine`, and `GroqLLM`).

3. **Hybrid Retrieval Subsystem (`backend/engine.py`)**:
   - **Qdrant Dense Search (`QdrantSearchEngine`)**: Powered by **Qdrant Cloud Inference** (`sentence-transformers/all-minilm-l6-v2`) over `QDRANT_COLLECTION` (defaults to `FINANCE`) — zero local `torch` or ML weights required.
   - **BM25 Sparse Fallback (`BM25SearchEngine`)**: Lexical fallback fitted on the active 5-day corpus.

4. **Automated Daily Market Memory (`backend/pulse_scraper.py`)**:
   - Scrapes `https://pulse.zerodha.com` on startup and every 24 hours (`PULSE_SYNC_INTERVAL_HOURS`, default `24`) on persistent hosts (or via `POST /news/sync`).
   - Enforces a rolling **5-day retention window** (`PULSE_RETENTION_DAYS`, default `5`) by pruning points older than 5 days in Qdrant (`published_ts` filter) before upserting fresh articles.

5. **FastAPI Service (`backend/app.py`)**:
   - `GET /health` — Service, LangGraph research agent, HITL portfolio agent, and last Zerodha Pulse sync status.
   - `GET /news/status`, `POST /news/sync` — Inspect or trigger Zerodha Pulse scrape, 5-day prune, and BM25 refresh.
   - `POST /ask` — Executes `LangGraphRAGPipeline` for research and market Q&A.
   - `GET /portfolio`, `POST /portfolio/capital`, `POST /portfolio/agent/propose`, `POST /portfolio/agent/approve` — Manage capital, live `yfinance` valuations, and HITL trade execution.

The frontend (`frontend/`) is a React + TypeScript + Tailwind CSS + shadcn/ui workspace featuring:
- Institutional navy/cobalt/gold **FinSight Agent** theme and custom market-chart brand icon
- **Research Chat (`/`)** with rich Markdown, GFM tables, and KaTeX LaTeX math rendering
- **Portfolio Manager (`/portfolio`)** for setting total capital (`XYZ`), tracking live `yfinance` holdings, and approving/rejecting/modifying HITL trade proposals
- Collapsible sidebar, scrollable analyst & trader quick-start prompts, browser-local history (`localStorage`), and voice input

---

## Running Locally

### 1. Backend (`backend/`)

Copy `backend/.env.example` to `backend/.env` and configure:

```env
QDRANT_CLUSTER_ENDPOINT=<your-qdrant-url>
QDRANT_API=<your-qdrant-api-key>
GROQ_API=<your-groq-api-key>
# Optional overrides:
# QDRANT_COLLECTION=FINANCE
# GROQ_MODEL=openai/gpt-oss-120b
# PULSE_RETENTION_DAYS=5
# PULSE_SYNC_INTERVAL_HOURS=24
```

Install dependencies with `uv` (Python 3.11+) and start FastAPI:

```sh
cd backend
uv sync --locked
.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000
```

You can also run the Zerodha Pulse sync script standalone:

```sh
cd backend
.\.venv\Scripts\python.exe pulse_scraper.py
```

### 2. Frontend (`frontend/`)

```sh
cd frontend
npm install
npm run dev
```

By default, the frontend targets `https://finance-advisor-agent-pi.vercel.app`. To point to your local backend, create `frontend/.env`:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

---

## Integration Notes

- **Qdrant Cloud Inference (`backend/engine.py`)**: Reads `QDRANT_CLUSTER_ENDPOINT` and `QDRANT_API` from `backend/.env` and uses Qdrant Cloud Inference (`sentence-transformers/all-minilm-l6-v2`) with a `published_ts` float payload index for automated 5-day pruning.
- **LLM Setup (`backend/engine.py`)**: Uses `GroqLLM` when `GROQ_API` is set (default `openai/gpt-oss-120b`), with optional `GeminiLLM` (`GEMINI_API_KEY`) or offline `OllamaLLM` support.
