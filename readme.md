# FinSight Agent — Agentic AI Financial Advisor & Portfolio Manager

**FinSight Agent** is an **Agentic AI & Hybrid RAG Financial Advisory and Portfolio Management platform** built for **equity analysts, portfolio managers, and active traders**. It combines two **LangGraph** state graphs, a **Hybrid RAG** subsystem (Qdrant Cloud Inference + BM25 sparse fallback), live equity data (`yfinance`), automated 5-day Zerodha Pulse market-news ingestion, and Human-in-the-Loop (HITL) portfolio execution.

> 📄 **Exact System Architecture & Overview PDF**: [docs/FinSight_Agent_Architecture.pdf](docs/FinSight_Agent_Architecture.pdf)

---

## Exact Architecture Overview

The backend (`backend/`) runs FastAPI with two LangGraph workflows sharing Qdrant Cloud Inference, `BM25Okapi`, Groq LLM, and `yfinance`:

1. **Advisory & Research Agent (`backend/langgraph_rag.py` — `FinancialAgentGraph`)**:
   - **Graph Flow**: `multilingual_node` → `agent_reason_node` ⇄ `tool_executor_node` (up to 2 tool rounds) → `back_translate_node`.
   - **Reasoning + Native Tool Calling**: Uses `GroqLLM.generate_with_tools` (`openai/gpt-oss-120b`, `tool_choice="auto"`) to answer financial theory, valuation formulas, and risk questions directly, or invoke registered tools when external market data is needed:
     - **`search_market_news_rag`**: Calls `ArchitecturalRAGPipeline` (Hybrid RAG over 5-day Zerodha Pulse news & indexed research docs).
     - **`get_live_stock_quote`**: Fetches real-time prices, 1D/5D returns, and currency conversion (`USDINR=X`) via `yfinance`.
     - **`get_portfolio_summary`**: Reads live-valued cash balance, holdings, P&L, and HITL trade history from client `portfolio_state` or backend JSON storage.

2. **Hybrid RAG Subsystem (`backend/engine.py` — `ArchitecturalRAGPipeline`)**:
   - **Query & Intent Processing (`QueryEngine`)**: Tokenization (NLTK / regex fallback), stopword filtering, and intent tagging (`definition`, `procedural`, `causal`, `general`).
   - **Dense Vector Retrieval (`QdrantSearchEngine`)**: Queries Qdrant collection `FINANCE` using **Qdrant Cloud Inference** (`sentence-transformers/all-minilm-l6-v2`, 384 dimensions) filtered at `score_threshold = 0.35`.
   - **Sparse Lexical Fallback (`BM25SearchEngine`)**: Automatically invokes `BM25Okapi` over the indexed corpus if Qdrant dense retrieval returns no matches above `0.35`.
   - **Post-Retrieval Scoring**: Applies `ReasoningEngine`, `InformationFilter` (confidence, Jaccard relevance, length-adjusted score), `TokenizationDB`, `MarketStorageEconomy`, and `CombiningEngine` before returning structured context to the agent.

3. **HITL Portfolio Management Agent (`backend/portfolio_agent.py`, `backend/portfolio_store.py`)**:
   - **Graph Flow**: `parse_intent` → (`discover_from_pulse` | `fetch_market_data`) → `analyze_news_and_propose` → `human_approval_gate` (`interrupt()`) → `execute_trade` (`Command(resume=...)`).
   - **RAG Inside Portfolio Decisions**:
     - In `discovery` mode, `discover_from_pulse` runs two Qdrant searches (`top_k=12` positive + `top_k=8` negative catalysts) and maps top liquid equities to Yahoo Finance tickers.
     - In `analyze_news_and_propose`, the agent queries Qdrant (`top_k=6`, threshold `0.25`) for stock-specific Pulse news alongside live `yfinance` 1D/5D price action and portfolio cash/holdings to propose `BUY X` or `SELL Y`.
   - **Human-in-the-Loop Gate & Serverless Continuity**: Suspends at `interrupt()` (`MemorySaver`) so the user can **approve**, **reject**, or **override `X`/`Y`**, and supports stateless `proposal` + `portfolio_state` resume fallback across serverless deployments.

4. **Automated 5-Day Zerodha Pulse Ingestion (`backend/pulse_scraper.py`)**:
   - Scrapes `https://pulse.zerodha.com` (`li.box.item` and `ul.similar li`), converts IST timestamps to UTC epoch `published_ts`, deduplicates via deterministic `uuid5`, and deletes vectors older than `PULSE_RETENTION_DAYS` (default `5`) before upserting.
   - Persistent hosts refresh every 24h via `_daily_pulse_sync_loop`; serverless hosts (`VERCEL=1`) load existing Qdrant documents at startup and support manual refreshes via `POST /news/sync`.

5. **FastAPI Service & Persistence Boundaries (`backend/app.py`)**:
   - `GET /health`, `GET /news/status`, `POST /news/sync`
   - `POST /ask` — Executes `FinancialAgentGraph` and returns `answer`, `rag_used`, `tools_used`, `agent_mode`, `live_quotes`, and `retrieved_documents`.
   - `GET /portfolio`, `POST /portfolio/valuation`, `POST /portfolio/capital`, `POST /portfolio/agent/propose`, `POST /portfolio/agent/approve`
   - **Persistence Note**: Chat threads (`finsight_agent_conversations`, `finsight_agent_messages`) and portfolio state (`finsight_agent_portfolio_v1`) persist per browser in `localStorage` and sync to FastAPI via `portfolio_state` payloads (alongside `portfolio_data.json` / `/tmp` on the backend), with no multi-user auth or remote SQL database required.

The frontend (`frontend/`) is a React + TypeScript + Tailwind CSS + shadcn/ui workspace featuring:
- **Android & Mobile Responsive UI**: `100dvh`, `viewport-fit=cover`, `interactive-widget=resizes-content`, touch-accessible drawer controls, stacked forms, scrollable GFM/KaTeX blocks, and mobile holding cards (`md:hidden`).
- **Research Chat (`/`)**: Per-message tool telemetry badges (`Agent Reasoning`, `Market News RAG`, `Live Market Quote`, `Portfolio Summary`), Markdown/GFM tables, KaTeX math, and voice input.
- **Persistent Portfolio Manager (`/portfolio`)**: Auto-saves capital (`XYZ`), cash, holdings, and HITL trade history in `localStorage`, re-valuing holdings via `POST /portfolio/valuation` on every refresh.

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
