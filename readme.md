# FinSight Agent — Agentic AI Financial Advisor & Portfolio Manager

**FinSight Agent** is an **Agentic AI Financial Advisory & Portfolio Management platform** built for **equity analysts, portfolio managers, and active traders**. Powered by **LangGraph**, it coordinates autonomous reasoning, specialized financial tools, live market data, daily market news intelligence, and Human-in-the-Loop (HITL) portfolio execution.

> 📄 **Full System Architecture & Overview PDF**: [docs/FinSight_Agent_Architecture.pdf](docs/FinSight_Agent_Architecture.pdf)

---

## Agentic Architecture Overview

The backend (`backend/`) is powered by FastAPI and two stateful LangGraph workflows supported by automated market-news memory:

1. **Financial Advisory Agent (`backend/langgraph_rag.py` — `FinancialAgentGraph`)**:
   - **Graph Topology**: `multilingual_node` → `agent_reason_node` ⇄ `tool_executor_node` → `back_translate_node`.
   - **Autonomous Reasoning & Tool Use**: Analyzes user intent, answers conceptual, valuation, and quantitative finance questions directly via `GroqLLM` (`openai/gpt-oss-120b`), and invokes specialized tools when external data is required:
     - **`search_market_news_rag`**: Hybrid RAG search over 5-day Zerodha Pulse market news & indexed financial documents (Qdrant Cloud Inference + BM25).
     - **`get_live_stock_quote`**: Real-time equity quotes, 1D/5D momentum, and currency conversion (`USDINR=X`) via `yfinance`.
     - **`get_portfolio_summary`**: Reads current portfolio capital, cash balance, live holdings, P&L, and HITL trade history.

2. **HITL Portfolio Management Agent (`backend/portfolio_agent.py`, `backend/portfolio_store.py`)**:
   - **Intent & Discovery Routing (`parse_intent` / `discover_from_pulse`)**: Handles both direct stock commands (*"Buy Tech Mahindra"*) and open-ended discovery requests (*"Suggest which stocks to buy right now and how much amount?"*).
   - **Live Market Valuation (`fetch_market_data`)**: Fetches real-time `yfinance` prices, 1D/5D returns, and automatic FX conversion (`USDINR=X`).
   - **Thesis & Sizing (`analyze_news_and_propose`)**: Combines market quotes, portfolio constraints, and recent Zerodha Pulse news catalysts to propose `BUY` (`X` from available cash) or `SELL` (`Y` from existing holdings).
   - **Human-in-the-Loop Gate (`human_approval_gate`)**: Pauses graph execution via LangGraph `interrupt()` and `MemorySaver` (with stateless proposal fallback for serverless deployments), letting the user **approve**, **reject**, or **override `X`/`Y` amounts** before updating holdings and the audit log.

3. **Automated Daily Market Memory (`backend/pulse_scraper.py`, `backend/engine.py`)**:
   - Scrapes `https://pulse.zerodha.com` on startup and every 24 hours (`PULSE_SYNC_INTERVAL_HOURS`, default `24`) on persistent hosts (or via `POST /news/sync`).
   - Enforces a rolling **5-day retention window** (`PULSE_RETENTION_DAYS`, default `5`) in Qdrant (`QDRANT_COLLECTION`, default `FINANCE`) with **Qdrant Cloud Inference** (`sentence-transformers/all-minilm-l6-v2`) and a synchronized **BM25 (`BM25Okapi`)** sparse index.

4. **FastAPI Service & Persistent Portfolio Sync (`backend/app.py`)**:
   - `GET /health` — Service readiness, agent status, and Zerodha Pulse sync metadata.
   - `GET /news/status`, `POST /news/sync` — Inspect or trigger Zerodha Pulse scrape, 5-day prune, and BM25 refresh.
   - `POST /ask` — Runs `FinancialAgentGraph` and returns the Markdown response alongside `tools_used`, `agent_mode`, and any `live_quotes` or `retrieved_documents`.
   - `GET /portfolio`, `POST /portfolio/valuation`, `POST /portfolio/capital`, `POST /portfolio/agent/propose`, `POST /portfolio/agent/approve` — Manage capital, live `yfinance` valuations, and HITL trade execution with client-state synchronization across refreshes.

The frontend (`frontend/`) is a React + TypeScript + Tailwind CSS + shadcn/ui workspace featuring:
- Institutional navy/cobalt/gold **FinSight Agent** theme and custom market-chart brand icon
- **Android & Mobile Responsive UI**: `100dvh` viewport sizing, Android soft-keyboard adaptation (`interactive-widget=resizes-content`), touch-accessible drawer/delete controls, stacked mobile inputs, and card-based mobile holdings views
- **Agent Tool Telemetry**: Per-message badges (`Agent Reasoning`, `Market News RAG`, `Live Market Quote`, `Portfolio Summary`)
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
