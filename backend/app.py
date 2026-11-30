import asyncio
import os
from typing import Any, Dict, List, Literal, Optional

from dotenv import load_dotenv
load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from engine import BM25SearchEngine, QdrantSearchEngine
from langgraph_rag import FinancialAgentGraph, LangGraphRAGPipeline
from main import MultilingualProcessor
from portfolio_agent import PortfolioAgentGraph
from portfolio_store import get_portfolio_snapshot, set_portfolio_capital
from pulse_scraper import DEFAULT_RETENTION_DAYS, sync_pulse_to_qdrant


def _to_texts(items: Any) -> List[Dict[str, Any]]:
    """Ensure docs are returned in dict[text] format for BM25."""
    docs: List[Dict[str, Any]] = []
    if not items:
        return docs
    for it in items:
        if isinstance(it, dict):
            if "text" in it:
                docs.append(it)
            elif "content" in it:
                docs.append({"text": it["content"]})
            elif "page_content" in it:
                docs.append({"text": it["page_content"]})
        elif isinstance(it, str):
            docs.append({"text": it})
        else:
            v = getattr(it, "page_content", None)
            docs.append({"text": v if isinstance(v, str) else str(it)})
    return docs


# ------------ FastAPI & CORS ------------
app = FastAPI(title="FinSight Agent - LangGraph Financial Advisor & Portfolio Service")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # tighten in prod
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ------------ Globals ------------
pipeline: Optional[LangGraphRAGPipeline] = None
portfolio_agent: Optional[PortfolioAgentGraph] = None
qdrant_engine: Optional[QdrantSearchEngine] = None
bm25_engine: Optional[BM25SearchEngine] = None
sync_task: Optional[asyncio.Task] = None
sync_lock = asyncio.Lock()
last_sync_summary: Optional[Dict[str, Any]] = None

RETENTION_DAYS = int(os.getenv("PULSE_RETENTION_DAYS", str(DEFAULT_RETENTION_DAYS)))
SYNC_INTERVAL_SECONDS = float(os.getenv("PULSE_SYNC_INTERVAL_HOURS", "24")) * 3600


async def _run_pulse_sync_and_refresh_bm25() -> Dict[str, Any]:
    """Scrape Zerodha Pulse, prune records > retention days, and re-fit BM25."""
    global qdrant_engine, bm25_engine, pipeline, last_sync_summary

    if qdrant_engine is None:
        coll = os.getenv("QDRANT_COLLECTION", "FINANCE")
        qdrant_engine = QdrantSearchEngine(collection_name=coll)

    async with sync_lock:
        loop = asyncio.get_running_loop()
        summary = await loop.run_in_executor(
            None,
            lambda: sync_pulse_to_qdrant(qdrant_engine, retention_days=RETENTION_DAYS),
        )

        docs = await loop.run_in_executor(None, qdrant_engine.fetch_all_documents)
        texts = _to_texts(docs)

        new_bm25 = BM25SearchEngine()
        await new_bm25.fit(texts)
        bm25_engine = new_bm25

        if pipeline is not None:
            pipeline.bm25_engine = new_bm25
            pipeline.qdrant_engine = qdrant_engine

        summary["indexed_documents_total"] = len(texts)
        last_sync_summary = summary
        print(f"✓ BM25 refreshed with {len(texts)} documents from Qdrant")
        return summary


async def _daily_pulse_sync_loop() -> None:
    """Background task that refreshes Zerodha Pulse data once every 24 hours."""
    while True:
        try:
            await asyncio.sleep(SYNC_INTERVAL_SECONDS)
            print("⏰ Running scheduled daily Zerodha Pulse sync...")
            await _run_pulse_sync_and_refresh_bm25()
        except asyncio.CancelledError:
            break
        except Exception as e:
            print(f"⚠️ Scheduled Zerodha Pulse sync failed: {e}")


# ------------ Startup & Shutdown ------------
@app.on_event("startup")
async def _startup():
    global pipeline, portfolio_agent, qdrant_engine, bm25_engine, sync_task

    coll = os.getenv("QDRANT_COLLECTION", "FINANCE")
    is_serverless = bool(os.getenv("VERCEL"))
    print("🌟 Initializing FinSight Agent LangGraph pipelines with collection:", coll)

    qdrant_engine = QdrantSearchEngine(collection_name=coll)

    has_existing_docs = False
    if is_serverless:
        try:
            if qdrant_engine.client.collection_exists(coll):
                has_existing_docs = qdrant_engine.client.count(collection_name=coll).count > 0
        except Exception:
            has_existing_docs = False

    if is_serverless and has_existing_docs:
        docs = qdrant_engine.fetch_all_documents()
        texts = _to_texts(docs)
        bm25_engine = BM25SearchEngine()
        await bm25_engine.fit(texts)
    else:
        try:
            await _run_pulse_sync_and_refresh_bm25()
        except Exception as e:
            print(f"⚠️ Initial Zerodha Pulse sync failed, loading existing Qdrant docs: {e}")
            docs = qdrant_engine.fetch_all_documents()
            texts = _to_texts(docs)
            bm25_engine = BM25SearchEngine()
            await bm25_engine.fit(texts)

    if bm25_engine is None:
        bm25_engine = BM25SearchEngine()
        await bm25_engine.fit([])

    multilingual_processor = MultilingualProcessor()
    pipeline = FinancialAgentGraph(bm25_engine, qdrant_engine, multilingual_processor)
    portfolio_agent = PortfolioAgentGraph(qdrant_engine)
    if not is_serverless:
        sync_task = asyncio.create_task(_daily_pulse_sync_loop())
    print(f"✓ LangGraph Tool-Calling Agent & HITL Portfolio Agent ready (Qdrant Cloud Inference, {RETENTION_DAYS}-day retention)")


@app.on_event("shutdown")
async def _shutdown():
    global sync_task
    if sync_task is not None and not sync_task.done():
        sync_task.cancel()
        try:
            await sync_task
        except asyncio.CancelledError:
            pass


# ------------ Schemas ------------
class AskRequest(BaseModel):
    query: str
    portfolio_state: Optional[Dict[str, Any]] = None


class AskResponse(BaseModel):
    answer: str
    rag_used: bool = False
    tools_used: Optional[List[str]] = None
    agent_mode: Optional[str] = None
    live_quotes: Optional[List[Dict[str, Any]]] = None
    query_analysis: Optional[Dict[str, Any]] = None
    performance: Optional[Dict[str, Any]] = None
    economics: Optional[Dict[str, Any]] = None
    multilingual_info: Optional[Dict[str, Any]] = None
    retrieved_documents: Optional[List[Dict[str, Any]]] = None


class PortfolioValuationRequest(BaseModel):
    portfolio_state: Optional[Dict[str, Any]] = None


class SetCapitalRequest(BaseModel):
    total_capital: float
    currency: Optional[str] = "INR"
    reset_holdings: bool = False
    portfolio_state: Optional[Dict[str, Any]] = None


class PortfolioProposeRequest(BaseModel):
    query: str
    portfolio_state: Optional[Dict[str, Any]] = None


class PortfolioApproveRequest(BaseModel):
    thread_id: str
    decision: Literal["approve", "reject"]
    amount: Optional[float] = None
    proposal: Optional[Dict[str, Any]] = None
    portfolio_state: Optional[Dict[str, Any]] = None


# ------------ Endpoints ------------
@app.get("/health")
def health():
    return {
        "status": "ok",
        "pipeline_ready": pipeline is not None,
        "portfolio_agent_ready": portfolio_agent is not None,
        "architecture": "agentic_tool_calling",
        "retention_days": RETENTION_DAYS,
        "last_pulse_sync": last_sync_summary,
    }


@app.get("/news/status")
def news_status():
    return {
        "retention_days": RETENTION_DAYS,
        "sync_interval_hours": SYNC_INTERVAL_SECONDS / 3600,
        "last_sync": last_sync_summary,
    }


@app.post("/news/sync")
async def trigger_news_sync():
    summary = await _run_pulse_sync_and_refresh_bm25()
    return {"status": "ok", **summary}


@app.post("/ask", response_model=AskResponse)
async def ask(payload: AskRequest):
    global pipeline
    if pipeline is None:
        return {"answer": "⚠️ Pipeline not initialized", "rag_used": False, "tools_used": []}

    result = await pipeline.invoke(payload.query, portfolio_state=payload.portfolio_state)
    return {
        "answer": result.get("answer", ""),
        "rag_used": bool(result.get("rag_used", False)),
        "tools_used": result.get("tools_used", []),
        "agent_mode": result.get("agent_mode"),
        "live_quotes": result.get("live_quotes"),
        "query_analysis": result.get("query_analysis"),
        "performance": result.get("performance"),
        "economics": result.get("economics"),
        "multilingual_info": result.get("multilingual_info"),
        "retrieved_documents": result.get("retrieved_documents"),
    }


# ------------ Portfolio & HITL Agent Endpoints ------------
@app.get("/portfolio")
async def get_portfolio():
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, get_portfolio_snapshot)


@app.post("/portfolio/valuation")
async def get_portfolio_valuation(payload: PortfolioValuationRequest):
    """Re-value a persisted client portfolio state using live yfinance prices."""
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(
        None, lambda: get_portfolio_snapshot(payload.portfolio_state)
    )


@app.post("/portfolio/capital")
async def update_capital(payload: SetCapitalRequest):
    try:
        loop = asyncio.get_running_loop()
        updated = await loop.run_in_executor(
            None,
            lambda: set_portfolio_capital(
                total_capital=payload.total_capital,
                currency=payload.currency,
                reset_holdings=payload.reset_holdings,
                portfolio_data=payload.portfolio_state,
            ),
        )
        return await loop.run_in_executor(None, lambda: get_portfolio_snapshot(updated))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/portfolio/agent/propose")
async def propose_portfolio_trade(payload: PortfolioProposeRequest):
    global portfolio_agent
    if portfolio_agent is None:
        raise HTTPException(status_code=503, detail="Portfolio agent not initialized")
    if not payload.query.strip():
        raise HTTPException(status_code=400, detail="Query cannot be empty")
    return await portfolio_agent.propose(payload.query, portfolio_state=payload.portfolio_state)


@app.post("/portfolio/agent/approve")
async def approve_portfolio_trade(payload: PortfolioApproveRequest):
    global portfolio_agent
    if portfolio_agent is None:
        raise HTTPException(status_code=503, detail="Portfolio agent not initialized")
    if payload.decision == "approve" and payload.amount is not None and payload.amount <= 0:
        raise HTTPException(status_code=400, detail="Override amount must be greater than 0")
    try:
        return await portfolio_agent.resume(
            thread_id=payload.thread_id,
            decision=payload.decision,
            amount=payload.amount,
            proposal=payload.proposal,
            portfolio_state=payload.portfolio_state,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
