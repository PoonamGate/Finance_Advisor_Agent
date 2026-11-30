import asyncio
import json
import time
from typing import Any, Dict, List, Literal, Optional, TypedDict

from langgraph.graph import END, START, StateGraph

from engine import ArchitecturalRAGPipeline, llm
from portfolio_store import fetch_stock_quote, get_portfolio_snapshot


AGENT_TOOLS_SCHEMA: List[Dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "search_market_news_rag",
            "description": (
                "Hybrid RAG retrieval tool over the 5-day Zerodha Pulse Indian/global market news vector index "
                "(Qdrant Cloud Inference + BM25) and indexed financial documents. "
                "Call ONLY when the user asks about recent/latest market news, current corporate announcements, "
                "RBI/SEBI updates, IPOs, recent sector catalysts, or specific indexed documents. "
                "DO NOT call for general finance formulas, valuation theory, trading indicator concepts, "
                "risk/hedging explanations, greetings, or pure live share-price lookups."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Focused English search query for market news or financial document retrieval.",
                    },
                    "top_k": {
                        "type": "integer",
                        "description": "Number of chunks to retrieve (default 8).",
                        "default": 8,
                    },
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_live_stock_quote",
            "description": (
                "Fetch live equity price, 1-day change, 5-day change, native currency, and INR/USD value via Yahoo Finance (yfinance). "
                "Call when the user asks for the current share price, live quote, or recent price performance of a stock/company."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "symbol_or_company": {
                        "type": "string",
                        "description": "Company name or Yahoo Finance ticker (e.g. RELIANCE.NS, TECHM.NS, TCS.NS, NVDA, AAPL).",
                    },
                },
                "required": ["symbol_or_company"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_portfolio_summary",
            "description": (
                "Inspect the user's current managed portfolio snapshot: total portfolio value, available cash capital, "
                "live equity holdings, unrealized P&L, and recent HITL trade decisions. "
                "Call when the user asks about their own portfolio, cash, holdings, or position sizing."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
                "required": [],
            },
        },
    },
]


class AgentGraphState(TypedDict, total=False):
    raw_query: str
    portfolio_state: Optional[Dict[str, Any]]
    detected_language: str
    language_name: str
    english_translations: List[str]
    selected_translation: str
    selection_reason: str
    document_scores: List[float]
    messages: List[Dict[str, Any]]
    tool_calls_pending: List[Dict[str, Any]]
    tools_used: List[str]
    rag_used: bool
    rag_result: Dict[str, Any]
    retrieved_documents: List[Dict[str, Any]]
    live_quotes: List[Dict[str, Any]]
    iterations: int
    start_time: float
    english_answer: str
    final_answer: str


class FinancialAgentGraph(ArchitecturalRAGPipeline):
    """
    True Agentic AI LangGraph Orchestrator for FinSight Agent.

    Workflow:
      multilingual_node -> agent_reason_node
                             ├─(tool_calls)─> tool_executor_node ─> agent_reason_node
                             └─(direct/final)─> back_translate_node -> END

    RAG (`search_market_news_rag`) is strictly an on-demand tool invoked ONLY when the query
    requires recent market news or indexed documents. Conceptual finance, math, strategy,
    and general advisory questions are answered directly by the agent without invoking RAG.
    """

    def __init__(self, bm25_engine: Any, qdrant_engine: Any, multilingual_processor: Any):
        super().__init__(bm25_engine, qdrant_engine)
        self.multilingual_processor = multilingual_processor
        self.graph = self._build_graph()

    def _build_graph(self):
        builder = StateGraph(AgentGraphState)
        builder.add_node("multilingual_node", self._multilingual_node)
        builder.add_node("agent_reason_node", self._agent_reason_node)
        builder.add_node("tool_executor_node", self._tool_executor_node)
        builder.add_node("back_translate_node", self._back_translate_node)

        builder.add_edge(START, "multilingual_node")
        builder.add_edge("multilingual_node", "agent_reason_node")
        builder.add_conditional_edges(
            "agent_reason_node",
            self._route_after_agent,
            {
                "tools": "tool_executor_node",
                "done": "back_translate_node",
            },
        )
        builder.add_edge("tool_executor_node", "agent_reason_node")
        builder.add_edge("back_translate_node", END)
        return builder.compile()

    def _route_after_agent(self, state: AgentGraphState) -> Literal["tools", "done"]:
        if state.get("tool_calls_pending") and int(state.get("iterations", 0)) < 4:
            return "tools"
        return "done"

    async def _multilingual_node(self, state: AgentGraphState) -> Dict[str, Any]:
        query = state["raw_query"].strip()
        is_ascii = all(ord(c) < 128 for c in query)

        if is_ascii:
            # Skip slow/noisy langdetect and Qdrant/BM25 scoring for English queries
            # so non-RAG queries never trigger retrieval implicitly.
            detected_lang = "en"
            lang_name = "English"
            translations = [query]
            best_translation = query
            selection_reason = "English/ASCII query — routed directly to agent without retrieval"
            scores: List[float] = []
        else:
            detected_lang = self.multilingual_processor.detect_language(query)
            lang_name = self.multilingual_processor.supported_languages.get(detected_lang, detected_lang)
            if detected_lang == "en":
                translations = [query]
                best_translation = query
                selection_reason = "English query — routed directly to agent"
                scores = []
            else:
                translations = self.multilingual_processor.generate_english_translations(query, detected_lang)
                best_translation = translations[0] if translations else query
                selection_reason = f"Translated from {lang_name} to English for agentic routing"
                scores = []

        system_prompt = (
            "You are FinSight Agent, an agentic AI financial advisor, equity research analyst, and portfolio strategist "
            "built for analysts and traders.\n\n"
            "You have 3 specialized tools:\n"
            "1. `search_market_news_rag`: Hybrid RAG search over our 5-day Zerodha Pulse market-news vector database "
            "(Qdrant Cloud Inference + BM25) and indexed financial documents.\n"
            "2. `get_live_stock_quote`: Real-time equity price, 1D/5D returns, and currency lookup via Yahoo Finance (`yfinance`).\n"
            "3. `get_portfolio_summary`: Current managed portfolio cash balance, holdings, P&L, and HITL trade history.\n\n"
            "CRITICAL AGENTIC ROUTING RULES:\n"
            "- ONLY invoke a tool when the user's question genuinely requires external/live data.\n"
            "- If the user asks about financial concepts, valuation theory (e.g., EV/EBITDA, DCF, FCF yield), technical setups "
            "(e.g., RSI divergence, ATR stops, volume profile), options/hedging mechanics, portfolio risk math, or general finance advice, "
            "ANSWER DIRECTLY without calling `search_market_news_rag`.\n"
            "- Invoke `search_market_news_rag` ONLY when the query asks about recent/latest news, market catalysts, "
            "today's/this week's events, RBI/SEBI announcements, corporate news, or indexed filings.\n"
            "- Invoke `get_live_stock_quote` when current market price or live 1D/5D performance is needed (append `.NS` for Indian NSE tickers if helpful).\n"
            "- Invoke `get_portfolio_summary` when the user refers to their own portfolio, cash, holdings, or allocations.\n"
            "- Be efficient: normally 1 tool call (e.g., a single `search_market_news_rag` or `get_live_stock_quote` call) is enough. "
            "Once tool results are returned, immediately synthesize your final answer—do not repeatedly call the same tool.\n"
            "- Format responses clearly in Markdown (headings, crisp bullet lists, comparison tables when helpful, and `$...$` / `$$...$$` for math). "
            "If you used `search_market_news_rag` or `get_live_stock_quote`, cite concrete figures, headlines, dates, and sources returned by the tool."
        )

        initial_messages: List[Dict[str, Any]] = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": best_translation},
        ]

        return {
            "detected_language": detected_lang,
            "language_name": lang_name,
            "english_translations": translations,
            "selected_translation": best_translation,
            "selection_reason": selection_reason,
            "document_scores": scores,
            "messages": initial_messages,
            "tools_used": [],
            "rag_used": False,
            "retrieved_documents": [],
            "live_quotes": [],
            "rag_result": {},
            "iterations": 0,
            "start_time": time.time(),
        }

    async def _agent_reason_node(self, state: AgentGraphState) -> Dict[str, Any]:
        messages = list(state.get("messages") or [])
        iterations = int(state.get("iterations", 0))

        # Allow up to 2 tool rounds, then force pure text synthesis without tool messages
        allow_tools = iterations < 2

        if hasattr(llm, "generate_with_tools") and allow_tools:
            resp = await llm.generate_with_tools(
                messages,
                tools=AGENT_TOOLS_SCHEMA,
                tool_choice="auto",
                temperature=0.25,
                max_tokens=4096,
            )
            content = resp.get("content") or ""
            tool_calls = resp.get("tool_calls") or []
        else:
            tool_observations = [
                f"[{m.get('name', 'tool')}]: {m.get('content', '')}"
                for m in messages
                if m.get("role") == "tool"
            ]
            synthesis_messages = [
                {
                    "role": "system",
                    "content": (
                        "You are FinSight Agent, an agentic AI financial advisor. "
                        "Synthesize a clear, well-structured Markdown answer using ONLY plain text/Markdown. "
                        "Do NOT attempt to call or output any function/tool syntax."
                    ),
                },
                {
                    "role": "user",
                    "content": (
                        f"User Query: {state.get('selected_translation') or state['raw_query']}\n\n"
                        f"Collected Tool Findings:\n" + ("\n\n".join(tool_observations) or "None")
                    ),
                },
            ]
            content = await llm.generate(synthesis_messages, temperature=0.25, max_tokens=4096)
            tool_calls = []

        if tool_calls:
            assistant_msg: Dict[str, Any] = {
                "role": "assistant",
                "content": content or None,
                "tool_calls": [
                    {
                        "id": tc["id"],
                        "type": "function",
                        "function": {
                            "name": tc["name"],
                            "arguments": tc.get("raw_arguments") or json.dumps(tc.get("arguments", {})),
                        },
                    }
                    for tc in tool_calls
                ],
            }
            messages.append(assistant_msg)
            print(f"🤖 [FinSight Agent] Tool call(s): {[tc['name'] for tc in tool_calls]}")
            return {
                "messages": messages,
                "tool_calls_pending": tool_calls,
                "iterations": iterations + 1,
            }

        print(f"🤖 [FinSight Agent] Direct/final synthesis (tools used: {state.get('tools_used', [])})")
        return {
            "messages": messages + [{"role": "assistant", "content": content}],
            "tool_calls_pending": [],
            "english_answer": content,
        }

    async def _tool_executor_node(self, state: AgentGraphState) -> Dict[str, Any]:
        messages = list(state.get("messages") or [])
        pending = list(state.get("tool_calls_pending") or [])
        tools_used = list(state.get("tools_used") or [])
        rag_used = bool(state.get("rag_used", False))
        rag_result = dict(state.get("rag_result") or {})
        retrieved_documents = list(state.get("retrieved_documents") or [])
        live_quotes = list(state.get("live_quotes") or [])

        portfolio_state = state.get("portfolio_state")
        portfolio_currency = str((portfolio_state or {}).get("currency") or "INR").upper()
        loop = asyncio.get_running_loop()

        for tc in pending:
            tool_name = tc.get("name", "")
            args = tc.get("arguments") or {}
            tool_output: Any

            if tool_name == "search_market_news_rag":
                rag_used = True
                rag_query = str(args.get("query") or state.get("selected_translation") or state["raw_query"])
                top_k = int(args.get("top_k") or 8)
                res = await ArchitecturalRAGPipeline.invoke(self, rag_query, top_k=top_k)
                rag_result = res
                docs = res.get("retrieved_documents") or []
                for d in docs:
                    if d not in retrieved_documents:
                        retrieved_documents.append(d)

                if docs:
                    formatted_docs = [
                        {
                            "title": d.get("title") or "Market News / Document",
                            "feed": d.get("feed") or d.get("source_type") or "Knowledge Base",
                            "published_at": d.get("published_at") or "",
                            "url": d.get("url") or "",
                            "score": round(float(d.get("score", 0.0)), 3),
                            "text": (d.get("text") or d.get("content") or "")[:700],
                        }
                        for d in docs[:top_k]
                    ]
                    tool_output = {
                        "status": "ok",
                        "documents_found": len(formatted_docs),
                        "documents": formatted_docs,
                    }
                else:
                    tool_output = {
                        "status": "empty",
                        "documents_found": 0,
                        "message": "No matching Zerodha Pulse headlines or indexed documents found above relevance threshold.",
                    }

            elif tool_name == "get_live_stock_quote":
                sym = str(args.get("symbol_or_company") or "").strip()
                candidates = [sym.upper()] if sym else []
                quote = await loop.run_in_executor(
                    None,
                    lambda c=candidates, q=sym, cur=portfolio_currency: fetch_stock_quote(
                        c, portfolio_currency=cur, fallback_query=q
                    ),
                )
                if quote:
                    live_quotes.append(quote)
                    tool_output = {"status": "ok", "quote": quote}
                else:
                    tool_output = {
                        "status": "not_found",
                        "message": f"Could not find live quote for '{sym}'. Try exact Yahoo ticker (e.g., RELIANCE.NS, NVDA).",
                    }

            elif tool_name == "get_portfolio_summary":
                snapshot = await loop.run_in_executor(
                    None, lambda ps=portfolio_state: get_portfolio_snapshot(ps)
                )
                tool_output = {"status": "ok", "portfolio": snapshot}

            else:
                tool_output = {"status": "error", "message": f"Unknown tool: {tool_name}"}

            if tool_name and tool_name not in tools_used:
                tools_used.append(tool_name)

            messages.append(
                {
                    "role": "tool",
                    "tool_call_id": tc["id"],
                    "name": tool_name,
                    "content": json.dumps(tool_output, default=str),
                }
            )

        return {
            "messages": messages,
            "tool_calls_pending": [],
            "tools_used": tools_used,
            "rag_used": rag_used,
            "rag_result": rag_result,
            "retrieved_documents": retrieved_documents,
            "live_quotes": live_quotes,
        }

    async def _back_translate_node(self, state: AgentGraphState) -> Dict[str, Any]:
        detected_lang = state.get("detected_language", "en")
        english_answer = state.get("english_answer", "")
        if detected_lang != "en" and english_answer:
            final_answer = self.multilingual_processor.translate_to_original_language(
                english_answer, detected_lang
            )
        else:
            final_answer = english_answer
        return {"final_answer": final_answer}

    async def invoke(
        self,
        query: str,
        portfolio_state: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        initial_state: AgentGraphState = {"raw_query": query}
        if portfolio_state is not None:
            initial_state["portfolio_state"] = portfolio_state

        final_state = await self.graph.ainvoke(initial_state)

        rag_result = dict(final_state.get("rag_result") or {})
        tools_used = list(final_state.get("tools_used") or [])
        rag_used = bool(final_state.get("rag_used", False))
        elapsed = round(time.time() - float(final_state.get("start_time") or time.time()), 3)

        if rag_used and "get_live_stock_quote" not in tools_used:
            agent_mode = "rag_grounded"
        elif tools_used:
            agent_mode = "tool_assisted"
        else:
            agent_mode = "direct_reasoning"

        result: Dict[str, Any] = {
            **rag_result,
            "answer": final_state.get("final_answer", ""),
            "rag_used": rag_used,
            "tools_used": tools_used,
            "agent_mode": agent_mode,
            "live_quotes": final_state.get("live_quotes", []),
            "retrieved_documents": final_state.get("retrieved_documents", []),
            "performance": {
                **(rag_result.get("performance") or {}),
                "processing_time": elapsed,
                "source_documents": len(final_state.get("retrieved_documents", [])),
                "rag_used": rag_used,
                "tools_used": tools_used,
            },
            "query_analysis": {
                **(rag_result.get("query_analysis") or {}),
                "original_query": query,
                "agent_mode": agent_mode,
                "rag_used": rag_used,
                "tools_used": tools_used,
            },
            "multilingual_info": {
                "original_query": final_state.get("raw_query", query),
                "detected_language": final_state.get("detected_language", "en"),
                "language_name": final_state.get("language_name", "English"),
                "english_translations": final_state.get("english_translations", [query]),
                "selected_translation": final_state.get("selected_translation", query),
                "selection_reason": final_state.get("selection_reason", ""),
                "document_scores": final_state.get("document_scores", []),
            },
        }

        if final_state.get("detected_language", "en") != "en":
            result["translated_answer"] = result["answer"]
            result["original_answer_english"] = final_state.get("english_answer", "")

        return result


# Backward-compatible alias for existing imports
LangGraphRAGPipeline = FinancialAgentGraph
