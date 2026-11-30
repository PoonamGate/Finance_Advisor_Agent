# FinSight Agent — Agentic AI Financial Advisor & Portfolio Manager

**FinSight Agent** is an **Agentic AI Financial Advisory & Portfolio Management platform** built for **equity analysts, portfolio managers, and active traders**. Instead of forcing every user prompt through a fixed RAG pipeline, FinSight Agent uses **LangGraph tool-calling orchestration** where **Hybrid RAG (`search_market_news_rag`) is strictly an on-demand tool**—invoked only when a query requires recent market news or indexed documents—alongside **live market data (`get_live_stock_quote`)**, **portfolio analytics (`get_portfolio_summary`)**, **Human-in-the-Loop (HITL) execution**, and **direct LLM financial reasoning**.

> 📄 **Full System Architecture & Overview PDF**: [docs/FinSight_Agent_Architecture.pdf](docs/FinSight_Agent_Architecture.pdf)

---

## Agentic Architecture Overview

The backend (`backend/`) is powered by FastAPI and two LangGraph agent workflows backed by automated 5-day market-news memory:

1. **LangGraph Tool-Calling Research Agent (`backend/langgraph_rag.py` — `FinancialAgentGraph`)**:
   - **Graph Topology**: `multilingual_node` → `agent_reason_node` ⇄ `tool_executor_node` → `back_translate_node`.
   - **Direct Reasoning Mode (`rag_used: false`)**: Conceptual finance questions, valuation formulas (EV/EBITDA, DCF, Sharpe), hedging theory, and trading indicator setups are answered directly by `GroqLLM` (`openai/gpt-oss-120b`) without unnecessary vector/BM25 retrieval.
   - **On-Demand Tools** (chosen autonomously via native Groq function/tool calling):
     - `search_market_news_rag`: Invokes the Hybrid RAG subsystem (Qdrant Cloud Inference + BM25 fallback) **only when** the query requires recent Zerodha Pulse market catalysts, regulatory news, or indexed filings.
     - `get_live_stock_quote`: Fetches real-time prices, 1D/5D momentum, and currency conversion (`USDINR=X`) via `yfinance`.
     - `get_portfolio_summary`: Inspects the user's current portfolio cash, holdings, unrealized P&L, and HITL trade history.

2. **LangGraph HITL Portfolio Agent (`backend/portfolio_agent.py`, `backend/portfolio_store.py`)**:
   - **Intent & Discovery Routing (`parse_intent` / `discover_from_pulse`)**: Distinguishes specific stock commands (*"Buy Tech Mahindra"*) from open-ended discovery queries (*"Suggest which stocks to buy right now and how much amount?"*), using Qdrant Pulse catalysts only when discovery/sentiment diligence is needed.
   - **Live Market Data (`fetch_market_data`)**: Fetches real-time `yfinance` prices, 1D/5D momentum, and automatic FX conversion (`USDINR=X`).
   - **Proposal & Sizing (`analyze_news_and_propose`)**: Synthesizes live quotes, capital/holdings, and relevant news to propose `BUY` (`X` from capital) or `SELL` (`Y` from holdings).
   - **Human-in-the-Loop Gate (`human_approval_gate`)**: Pauses graph execution via LangGraph `interrupt()` and `MemorySaver` (with stateless proposal fallback for serverless deployments), letting the user **approve**, **reject**, or **override `X`/`Y` amounts** before updating holdings and the audit log.

3. **Hybrid RAG Tool Subsystem (`backend/engine.py`)**:
   - **Qdrant Dense Search (`QdrantSearchEngine`)**: Powered by **Qdrant Cloud Inference** (`sentence-transformers/all-minilm-l6-v2`) over `QDRANT_COLLECTION` (defaults to `FINANCE`) — zero local `torch` or ML weights required.
   - **BM25 Sparse Fallback (`BM25SearchEngine`)**: Lexical fallback fitted on the active 5-day corpus.

4. **Automated Daily Market Memory (`backend/pulse_scraper.py`)**:
   - Scrapes `https://pulse.zerodha.com` on startup and every 24 hours (`PULSE_SYNC_INTERVAL_HOURS`, default `24`) on persistent hosts (or via `POST /news/sync`).
   - Enforces a rolling **5-day retention window** (`PULSE_RETENTION_DAYS`, default `5`) by pruning older records in Qdrant (`published_ts` filter) before upserting fresh articles.

5. **FastAPI Service & Persistent Portfolio Sync (`backend/app.py`)**:
   - `GET /health` — Service, tool-calling agent, HITL portfolio agent, `rag_mode: "tool_only"`, and Zerodha Pulse sync status.
   - `GET /news/status`, `POST /news/sync` — Inspect or trigger Zerodha Pulse scrape, 5-day prune, and BM25 refresh.
   - `POST /ask` — Executes `FinancialAgentGraph` and returns the Markdown response plus `rag_used`, `tools_used`, `agent_mode`, and optional `live_quotes`/`retrieved_documents`.
   - `GET /portfolio`, `POST /portfolio/valuation`, `POST /portfolio/capital`, `POST /portfolio/agent/propose`, `POST /portfolio/agent/approve` — Full portfolio lifecycle with live `yfinance` revaluation and client-state synchronization across page refreshes.

The frontend (`frontend/`) is a React + TypeScript + Tailwind CSS + shadcn/ui workspace featuring:
- Institutional navy/cobalt/gold **FinSight Agent** theme and custom market-chart brand icon
- **Android & Mobile Responsive UI**: `100dvh` viewport sizing, Android soft-keyboard adaptation (`interactive-widget=resizes-content`), touch-accessible drawer/delete controls, stacked mobile inputs, and card-based mobile holdings views
- **Agent Tool Telemetry Badges**: Every assistant reply displays whether **Direct Reasoning (No RAG)** or specific tools (`Market News RAG`, `Live Quote (yfinance)`, `Portfolio State`) were used
- **Research Chat (`/`)** with rich Markdown, GFM tables, and KaTeX LaTeX math rendering
- **Persistent Portfolio Manager (`/portfolio`)**: Auto-saves capital (`XYZ`), cash balance, holdings, and HITL trade history in browser `localStorage` (`finsight_agent_portfolio_v1`) and re-values live prices via `/portfolio/valuation` on every page refresh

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
- **LLM Setup (`backend/engine.py`)**: Uses `GroqLLM` (`generate` + native `generate_with_tools`) when `GROQ_API` is set (default `openai/gpt-oss-120b`), with optional `GeminiLLM` (`GEMINI_API_KEY`) or offline `OllamaLLM` support.
