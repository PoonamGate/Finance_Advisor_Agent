# FinSight RAG — Financial Advisor & Market Intelligence RAG

**FinSight RAG** is an AI-powered financial research and market advisory assistant designed for **equity analysts, portfolio managers, and active traders**. It preserves a hybrid Retrieval-Augmented Generation (RAG) architecture—combining dense vector search, sparse BM25 retrieval, structured reasoning, information filtering, and multilingual query processing—enriched by daily automated market news ingestion from **Zerodha Pulse** (`https://pulse.zerodha.com`).

---

## Architecture Overview

The backend (`backend/`) implements a modular multi-stage RAG pipeline with automated daily market news indexing:

1. **Zerodha Pulse Daily Scraper & 5-Day Rolling Retention (`backend/pulse_scraper.py`)**:
   - Scrapes financial and market headlines, summaries, sources, and timestamps from `https://pulse.zerodha.com`.
   - Automatically runs on backend startup and every 24 hours (`PULSE_SYNC_INTERVAL_HOURS`, default `24`) via a background scheduler in `backend/app.py`.
   - Enforces a rolling **5-day retention window** (`PULSE_RETENTION_DAYS`, default `5`) by deleting vector records older than 5 days from Qdrant before upserting fresh items, then refreshes the in-memory BM25 index.
2. **Multilingual Query Processor (`backend/main.py`)**:
   - Detects query language (`langdetect`) and translates non-English queries into English candidate variants (`deep-translator` / `googletrans` + financial keyword fallback).
   - Scores candidate translations against BM25 and Qdrant indices to select the best retrieval query, then translates the final answer back to the user's language when needed.
3. **Hybrid Retrieval (`backend/engine.py`)**:
   - **Qdrant Dense Search (`QdrantSearchEngine`)**: Semantic retrieval powered by **Qdrant Cloud Inference** (`sentence-transformers/all-minilm-l6-v2`) over `QDRANT_COLLECTION` (defaults to `FINANCE`) — no local `torch` or ML weights required.
   - **BM25 Sparse Search (`BM25SearchEngine`)**: Lexical fallback fitted on the active 5-day Qdrant corpus.
4. **Structured LangGraph RAG & HITL Portfolio Agent (`backend/langgraph_rag.py`, `backend/portfolio_agent.py`, `backend/portfolio_store.py`)**:
   - `LangGraphRAGPipeline` (`StateGraph`): Orchestrates multilingual query processing → hybrid Qdrant/BM25 retrieval & reasoning (`QueryEngine`, `ReasoningEngine`, `InformationFilter`, `TokenizationDB`, `MarketStorageEconomy`, `CombiningEngine`) → analyst synthesis (`GroqLLM`) → response translation.
   - `PortfolioAgentGraph` (`StateGraph` + `MemorySaver` + `interrupt` / `Command(resume=...)`): Extracts trade intent, fetches live prices & FX rates via `yfinance`, checks 5-day Zerodha Pulse news sentiment in Qdrant, pauses at a **Human-in-the-Loop (HITL)** gate to propose `BUY` (`X`) or `SELL` (`Y`), and executes or rejects with optional human-overridden `X`/`Y` amounts into `backend/portfolio_data.json`.
5. **FastAPI Service (`backend/app.py`)**:
   - `GET /health` — Service, RAG pipeline, portfolio agent, and last Zerodha Pulse sync status.
   - `GET /news/status`, `POST /news/sync` — Inspect or trigger Zerodha Pulse scrape + 5-day prune + BM25 refresh.
   - `POST /ask` — Executes `LangGraphRAGPipeline`.
   - `GET /portfolio`, `POST /portfolio/capital`, `POST /portfolio/agent/propose`, `POST /portfolio/agent/approve` — Manage capital, live holdings valuation, and HITL trade approvals.

The frontend (`frontend/`) is a React + TypeScript + Tailwind CSS + shadcn/ui workspace with:
- Institutional navy/cobalt financial advisor UI theme (`FinSight RAG`)
- **Research Chat** with rich Markdown, GFM tables, and KaTeX LaTeX math rendering
- **Portfolio (HITL)** section (`/portfolio`) for setting total capital, reviewing live `yfinance` holdings, and approving/rejecting/modifying agentic `BUY`/`SELL` proposals
- Collapsible sidebar and scrollable analyst & trader prompt recommendations
- Browser-local multi-thread conversation history (`localStorage`, no authentication required)
- Voice-to-text input support

---

## Running Locally

### 1. Backend (`backend/`)

Configure `backend/.env` with:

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

Start the FastAPI server:

```sh
cd backend
.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000
```

You can also run the Zerodha Pulse sync script standalone:

```sh
cd backend
python pulse_scraper.py
```

### 2. Frontend (`frontend/`)

```sh
cd frontend
npm install
npm run dev
```

Optionally configure `frontend/.env`:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

---

## Integration Notes

- **Qdrant Setup (`backend/engine.py`)**:
  Reads `QDRANT_CLUSTER_ENDPOINT` and `QDRANT_API` from `backend/.env` and indexes documents into `QDRANT_COLLECTION` (default `FINANCE`) with a `published_ts` float payload index for automated 5-day pruning.
- **LLM Setup (`backend/engine.py`)**:
  Uses `GroqLLM` when `GROQ_API` is set (default `openai/gpt-oss-120b`), or `GeminiLLM` if `GEMINI_API_KEY` is configured.
- **Offline Option with Ollama**:
  If you prefer running offline, you can configure Ollama (`llm = OllamaLLM("model")`).
