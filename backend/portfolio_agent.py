import asyncio
import json
import re
import uuid
from typing import Any, Dict, List, Literal, Optional, TypedDict

from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

from engine import llm
from portfolio_store import (
    execute_portfolio_trade,
    fetch_stock_quote,
    get_portfolio_snapshot,
    load_portfolio,
)


class PortfolioAgentState(TypedDict, total=False):
    """Shared state passed across nodes in the LangGraph HITL portfolio workflow."""

    user_request: str
    thread_id: str
    query_mode: Literal["specific_stock", "discovery"]
    ticker_candidates: List[str]
    backup_candidates: List[Dict[str, Any]]
    company_query: str
    requested_intent: str
    user_amount: Optional[float]
    discovery_notes: str
    discovery_news: List[Dict[str, Any]]
    quote: Optional[Dict[str, Any]]
    cash_balance: float
    portfolio_currency: str
    existing_shares: float
    existing_holding_value: float
    news_articles: List[Dict[str, Any]]
    sentiment: str
    recommended_action: str
    suggested_amount: float
    rationale: str
    error: Optional[str]
    human_decision: Optional[Dict[str, Any]]
    execution_result: Optional[Dict[str, Any]]
    portfolio_snapshot: Optional[Dict[str, Any]]
    portfolio_state: Optional[Dict[str, Any]]
    status: str


def _extract_json_block(text: str) -> Dict[str, Any]:
    """Parse a JSON object from an LLM response, stripping optional markdown fences."""
    cleaned = (text or "").strip()
    fenced = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fenced:
        cleaned = fenced.group(1).strip()
    else:
        brace = re.search(r"\{[\s\S]*\}", cleaned)
        if brace:
            cleaned = brace.group(0)
    return json.loads(cleaned)


class PortfolioAgentGraph:
    """
    LangGraph Human-in-the-Loop (HITL) agent for intelligent portfolio management.

    Supports both:
      1. Specific-stock requests (e.g., "Buy Tech Mahindra", "Should I sell RELIANCE?"):
         Resolves company names to Yahoo Finance tickers via LLM + yfinance.
      2. Open-ended discovery requests (e.g., "Suggest which stocks to buy right now and how much amount?"):
         Scans the 5-day Zerodha Pulse Qdrant index + existing holdings, identifies high-conviction
         stock opportunities with valid yfinance tickers, fetches live pricing, and proposes X/Y.

    Workflow Graph:
      parse_intent
        ├─(specific_stock)────────────────────┐
        └─(discovery)─> discover_from_pulse ──┴─> fetch_market_data
                                                    └─> analyze_news_and_propose
                                                          └─> human_approval_gate (LangGraph interrupt)
                                                                └─> execute_trade (Command resume)
    """

    def __init__(self, qdrant_engine: Any):
        """Compile the stateful LangGraph workflow with an in-memory HITL checkpointer."""
        self.qdrant_engine = qdrant_engine
        self.checkpointer = MemorySaver()
        self.graph = self._build_graph()

    def _build_graph(self):
        builder = StateGraph(PortfolioAgentState)
        builder.add_node("parse_intent", self._parse_intent_node)
        builder.add_node("discover_from_pulse", self._discover_from_pulse_node)
        builder.add_node("fetch_market_data", self._fetch_market_data_node)
        builder.add_node("analyze_news_and_propose", self._analyze_news_and_propose_node)
        builder.add_node("human_approval_gate", self._human_approval_gate_node)
        builder.add_node("execute_trade", self._execute_trade_node)

        builder.add_edge(START, "parse_intent")
        builder.add_conditional_edges(
            "parse_intent",
            self._route_after_intent,
            {
                "discovery": "discover_from_pulse",
                "specific_stock": "fetch_market_data",
            },
        )
        builder.add_conditional_edges(
            "discover_from_pulse",
            self._route_after_discovery,
            {"ok": "fetch_market_data", "error": END},
        )
        builder.add_conditional_edges(
            "fetch_market_data",
            self._route_after_quote,
            {"ok": "analyze_news_and_propose", "error": END},
        )
        builder.add_conditional_edges(
            "analyze_news_and_propose",
            self._route_after_proposal,
            {"propose": "human_approval_gate", "stop": END},
        )
        builder.add_edge("human_approval_gate", "execute_trade")
        builder.add_edge("execute_trade", END)

        return builder.compile(checkpointer=self.checkpointer)

    def _route_after_intent(self, state: PortfolioAgentState) -> Literal["discovery", "specific_stock"]:
        if state.get("query_mode") == "discovery":
            return "discovery"
        return "specific_stock"

    def _route_after_discovery(self, state: PortfolioAgentState) -> Literal["ok", "error"]:
        if state.get("error") or not state.get("ticker_candidates"):
            return "error"
        return "ok"

    def _route_after_quote(self, state: PortfolioAgentState) -> Literal["ok", "error"]:
        if state.get("error") or not state.get("quote"):
            return "error"
        return "ok"

    def _route_after_proposal(self, state: PortfolioAgentState) -> Literal["propose", "stop"]:
        if state.get("status") in ("error", "no_action"):
            return "stop"
        if state.get("recommended_action") not in ("BUY", "SELL"):
            return "stop"
        return "propose"

    async def _parse_intent_node(self, state: PortfolioAgentState) -> Dict[str, Any]:
        """
        Classify whether the user named a specific stock or asked for open-ended stock discovery,
        extract exact Yahoo Finance ticker candidates, trading intent, and optional currency amount.
        """
        user_request = state["user_request"].strip()
        messages = [
            {
                "role": "system",
                "content": (
                    "You are an institutional equity routing parser for FinSight Agent.\n"
                    "Classify the user's portfolio request and extract structured JSON ONLY (no markdown prose).\n\n"
                    "Output schema:\n"
                    "{\n"
                    '  "query_mode": "specific_stock" | "discovery",\n'
                    '  "ticker_candidates": ["<Yahoo Finance ticker>"],\n'
                    '  "company_query": "<clean company name or empty string>",\n'
                    '  "intent": "buy" | "sell" | "analyze",\n'
                    '  "user_amount": <number or null>\n'
                    "}\n\n"
                    "Classification rules:\n"
                    '1. Set "query_mode": "discovery" whenever the user asks an open-ended question without naming a specific company/ticker '
                    '(e.g. "Suggest which stocks to buy right now and how much amount?", "Which stock has positive news today?", '
                    '"What should I invest in?", "Review my portfolio for negative news", "Recommend top stocks to buy"). '
                    'For discovery mode, set "ticker_candidates": [] and "company_query": "".\n'
                    '2. Set "query_mode": "specific_stock" when a company or ticker IS named '
                    '(e.g. "Buy Tech Mahindra", "Invest 15000 in Reliance", "Should I buy NVDA?", "Sell TCS").\n'
                    "3. Ticker mapping rules for Yahoo Finance:\n"
                    "   - Indian NSE stocks MUST use .NS suffix (and .BO as backup): Tech Mahindra -> TECHM.NS, "
                    "Reliance -> RELIANCE.NS, TCS -> TCS.NS, Infosys -> INFY.NS, HDFC Bank -> HDFCBANK.NS, "
                    "ICICI Bank -> ICICIBANK.NS, SBI -> SBIN.NS, Tata Motors -> TATAMOTORS.NS, "
                    "Muthoot Finance -> MUTHOOTFIN.NS, Manappuram -> MANAPPURAM.NS, Bharti Airtel -> BHARTIARTL.NS, "
                    "ITC -> ITC.NS, Larsen & Toubro -> LT.NS.\n"
                    "   - US stocks use bare symbols: Nvidia -> NVDA, Apple -> AAPL, Microsoft -> MSFT, "
                    "Alphabet/Google -> GOOGL, Amazon -> AMZN, Meta -> META, Tesla -> TSLA, AMD -> AMD.\n"
                    '4. Set "user_amount" ONLY if the user explicitly typed a numeric investment/sell amount; otherwise null.'
                ),
            },
            {"role": "user", "content": user_request},
        ]

        query_mode: Literal["specific_stock", "discovery"] = "specific_stock"
        ticker_candidates: List[str] = []
        company_query = ""
        intent = "analyze"
        user_amount: Optional[float] = None

        try:
            raw = await llm.generate(messages, temperature=0.0, max_tokens=1500, json_mode=True)
            parsed = _extract_json_block(raw)
            mode_val = str(parsed.get("query_mode") or "").lower()
            if mode_val in ("specific_stock", "discovery"):
                query_mode = mode_val  # type: ignore[assignment]
            ticker_candidates = [
                str(t).strip().upper()
                for t in (parsed.get("ticker_candidates") or [])
                if str(t).strip()
            ]
            company_query = str(parsed.get("company_query") or "").strip()
            raw_intent = str(parsed.get("intent") or "analyze").lower()
            if raw_intent in ("buy", "sell", "analyze"):
                intent = raw_intent
            if parsed.get("user_amount") is not None:
                val = float(parsed["user_amount"])
                if val > 0:
                    user_amount = val

            if not ticker_candidates and not company_query:
                query_mode = "discovery"
        except Exception:
            lower = user_request.lower()
            discovery_cues = [
                "which stock",
                "what stock",
                "suggest",
                "recommend",
                "top pick",
                "best stock",
                "any stock",
                "where to invest",
                "what should i buy",
                "what should i sell",
                "based on news",
            ]
            if any(cue in lower for cue in discovery_cues) and not re.search(r"\b[A-Z]{2,6}(?:\.NS|\.BO)?\b", user_request):
                query_mode = "discovery"
            else:
                tokens = re.findall(r"\b[A-Za-z]{2,12}(?:\.NS|\.BO)?\b", user_request)
                stop = {
                    "BUY", "SELL", "STOCK", "STOCKS", "SHARES", "WORTH", "INVEST",
                    "SHOULD", "CHECK", "MY", "IN", "FOR", "OF", "THE", "WITH", "AND",
                    "WHICH", "WHAT", "RIGHT", "NOW", "HOW", "MUCH", "AMOUNT", "SUGGEST",
                }
                ticker_candidates = [t.upper() for t in tokens if t.upper() not in stop][:3]
                company_query = " ".join(ticker_candidates)
                if not ticker_candidates:
                    query_mode = "discovery"

            if "sell" in lower:
                intent = "sell"
            elif "buy" in lower or "invest" in lower:
                intent = "buy"

            amt_match = re.search(r"(?:rs\.?|inr|₹|\$)\s*(\d[\d,]*(?:\.\d+)?)", lower)
            if amt_match:
                try:
                    user_amount = float(amt_match.group(1).replace(",", ""))
                except ValueError:
                    pass

        return {
            "query_mode": query_mode,
            "ticker_candidates": ticker_candidates,
            "company_query": company_query,
            "requested_intent": intent,
            "user_amount": user_amount,
        }

    async def _discover_from_pulse_node(self, state: PortfolioAgentState) -> Dict[str, Any]:
        """
        Scan the 5-day Zerodha Pulse Qdrant vector database (plus existing portfolio holdings)
        to discover actionable BUY (positive news) or SELL (negative news) stock candidates and
        resolve them to exact Yahoo Finance ticker symbols via LLM reasoning.
        """
        portfolio = load_portfolio(state.get("portfolio_state"))
        portfolio_currency = portfolio.get("currency", "INR")
        cash_balance = float(portfolio.get("cash_balance", 0.0))
        holdings = portfolio.get("holdings", {})
        requested_intent = state.get("requested_intent", "analyze")

        # Pull broad positive & negative market catalysts from Zerodha Pulse in Qdrant
        pos_docs = await self.qdrant_engine.search(
            "stock shares rally surge growth profit bonus order win upgrade outlook buy",
            top_k=12,
        )
        neg_docs = await self.qdrant_engine.search(
            "stock fall crash scrutiny regulatory warning downgrade loss decline sell",
            top_k=8,
        )

        # Deduplicate & sort freshest first
        seen_ids = set()
        merged_news: List[Dict[str, Any]] = []
        for doc in pos_docs + neg_docs:
            key = doc.get("chunk_id") or doc.get("url") or doc.get("title")
            if not key or key in seen_ids:
                continue
            seen_ids.add(key)
            merged_news.append(
                {
                    "title": doc.get("title") or "Market News",
                    "feed": doc.get("feed") or "Zerodha Pulse",
                    "published_at": doc.get("published_at") or "",
                    "published_ts": float(doc.get("published_ts") or 0.0),
                    "url": doc.get("url") or "",
                    "score": round(float(doc.get("score", 0.0)), 3),
                    "text": doc.get("text", ""),
                }
            )

        merged_news.sort(key=lambda d: d.get("published_ts", 0.0), reverse=True)
        top_news = merged_news[:12]

        if not top_news:
            return {
                "error": (
                    "No Zerodha Pulse market news is currently indexed in the vector database. "
                    "Please sync news via /news/sync or specify a stock ticker directly."
                ),
                "status": "error",
            }

        news_digest = "\n\n".join(
            f"[{i}] ({n['feed']} | {n['published_at']}) {n['title']}\n{n['text'][:320]}"
            for i, n in enumerate(top_news, 1)
        )
        holdings_summary = (
            ", ".join(f"{t} ({h.get('shares', 0):.4f} sh)" for t, h in holdings.items())
            if holdings
            else "None (100% cash)"
        )

        messages = [
            {
                "role": "system",
                "content": (
                    "You are FinSight Agent's Lead Equity Discovery & Portfolio Strategist.\n"
                    "Your task is to read recent Zerodha Pulse news retrieved from our vector database, "
                    "identify specific publicly traded companies with clear positive (BUY) or negative (SELL) catalysts, "
                    "and map them to valid Yahoo Finance ticker symbols.\n\n"
                    "Rules:\n"
                    "- Prefer liquid, publicly traded equities actually mentioned in the news (e.g. Tech Mahindra -> TECHM.NS, "
                    "NVIDIA -> NVDA, Reliance -> RELIANCE.NS, TCS -> TCS.NS, Infosys -> INFY.NS, HDFC Bank -> HDFCBANK.NS, "
                    "Muthoot Finance -> MUTHOOTFIN.NS, Manappuram Finance -> MANAPPURAM.NS, Groww/Indian/US blue chips).\n"
                    "- Always include .NS (NSE) and .BO (BSE) suffix for Indian listed companies, and bare symbols for US stocks.\n"
                    "- If user wants to buy (or cash > 0 and asking what to buy), prioritize the strongest POSITIVE-news stock "
                    "to BUY. Only recommend SELL if the user specifically asked to sell OR holds a stock facing clear negative news.\n"
                    "- Provide 3 ranked stock candidates (primary best pick + 2 backups in case a ticker isn't listed on Yahoo Finance).\n"
                    "- Return ONLY strict JSON matching:\n"
                    "{\n"
                    '  "candidates": [\n'
                    '    {"company_name": "...", "ticker_candidates": ["SYM.NS", "SYM.BO"], "action": "BUY"|"SELL", "catalyst": "..."}\n'
                    "  ],\n"
                    '  "other_pulse_opportunities": "<1-2 sentence note summarizing 2 other notable stocks from the Pulse feed>"\n'
                    "}"
                ),
            },
            {
                "role": "user",
                "content": (
                    f"User Request: {state['user_request']}\n"
                    f"User Intent Hint: {requested_intent}\n"
                    f"Available Cash Capital: {cash_balance:.2f} {portfolio_currency}\n"
                    f"Current Holdings: {holdings_summary}\n\n"
                    f"Recent 5-Day Zerodha Pulse News:\n{news_digest}"
                ),
            },
        ]

        candidates: List[Dict[str, Any]] = []
        other_notes = ""
        try:
            raw = await llm.generate(messages, temperature=0.2, max_tokens=2048, json_mode=True)
            parsed = _extract_json_block(raw)
            candidates = parsed.get("candidates") or []
            other_notes = str(parsed.get("other_pulse_opportunities") or "").strip()
        except Exception as e:
            print(f"⚠️ Discovery LLM parse failed: {e}")

        if not candidates:
            return {
                "error": (
                    "Could not extract a clear tradeable stock candidate from the current Zerodha Pulse headlines. "
                    "Try specifying a ticker or sector (e.g., 'Buy Tech Mahindra' or 'Analyze NVDA')."
                ),
                "status": "error",
            }

        primary = candidates[0]
        primary_tickers = [str(t).strip().upper() for t in (primary.get("ticker_candidates") or []) if str(t).strip()]
        primary_company = str(primary.get("company_name") or "").strip()
        primary_action = str(primary.get("action") or "BUY").upper()

        return {
            "ticker_candidates": primary_tickers,
            "backup_candidates": candidates[1:],
            "company_query": primary_company,
            "requested_intent": "sell" if primary_action == "SELL" else "buy",
            "discovery_notes": other_notes,
            "discovery_news": top_news,
        }

    async def _resolve_ticker_via_llm(self, company_name: str) -> List[str]:
        """Ask the LLM for alternative Yahoo Finance symbols when an initial lookup fails."""
        try:
            raw = await llm.generate(
                [
                    {
                        "role": "system",
                        "content": (
                            "Convert the given company name into 1-4 exact Yahoo Finance ticker symbols "
                            "(use .NS/.BO for Indian stocks, bare symbol for US stocks). "
                            'Return ONLY JSON: {"tickers": ["..."]}'
                        ),
                    },
                    {"role": "user", "content": company_name},
                ],
                temperature=0.0,
                max_tokens=800,
                json_mode=True,
            )
            parsed = _extract_json_block(raw)
            return [str(t).strip().upper() for t in (parsed.get("tickers") or []) if str(t).strip()]
        except Exception:
            return []

    async def _fetch_market_data_node(self, state: PortfolioAgentState) -> Dict[str, Any]:
        """
        Fetch live stock pricing via yfinance for the primary candidate (or backup candidates in discovery mode),
        along with current portfolio cash balance and existing holding valuation.
        """
        portfolio = load_portfolio(state.get("portfolio_state"))
        portfolio_currency = portfolio.get("currency", "INR")
        cash_balance = float(portfolio.get("cash_balance", 0.0))

        loop = asyncio.get_running_loop()
        attempts: List[Dict[str, Any]] = [
            {
                "tickers": state.get("ticker_candidates", []),
                "company": state.get("company_query") or "",
            }
        ]
        for backup in state.get("backup_candidates") or []:
            attempts.append(
                {
                    "tickers": [str(t).strip().upper() for t in (backup.get("ticker_candidates") or []) if str(t).strip()],
                    "company": str(backup.get("company_name") or "").strip(),
                }
            )

        quote: Optional[Dict[str, Any]] = None
        for attempt in attempts:
            tickers = attempt["tickers"]
            company = attempt["company"]
            if not tickers and not company:
                continue

            quote = await loop.run_in_executor(
                None,
                lambda t=tickers, c=company: fetch_stock_quote(
                    t,
                    portfolio_currency=portfolio_currency,
                    fallback_query=c or None,
                ),
            )
            if quote:
                break

            # Secondary LLM ticker resolution fallback if company name was provided
            if company:
                extra_tickers = await self._resolve_ticker_via_llm(company)
                if extra_tickers:
                    quote = await loop.run_in_executor(
                        None,
                        lambda t=extra_tickers, c=company: fetch_stock_quote(
                            t,
                            portfolio_currency=portfolio_currency,
                            fallback_query=c,
                        ),
                    )
                    if quote:
                        break

        if not quote:
            target = state.get("company_query") or ", ".join(state.get("ticker_candidates") or []) or "the requested stock"
            return {
                "quote": None,
                "error": (
                    f"Could not find a live market quote on Yahoo Finance for '{target}'. "
                    "Try specifying a valid listed ticker such as RELIANCE.NS, TECHM.NS, TCS.NS, INFY.NS, or NVDA."
                ),
                "status": "error",
            }

        ticker = quote["ticker"]
        existing = portfolio.get("holdings", {}).get(ticker, {})
        existing_shares = float(existing.get("shares", 0.0))
        existing_holding_value = round(existing_shares * float(quote["price_in_portfolio_currency"]), 2)

        return {
            "quote": quote,
            "cash_balance": cash_balance,
            "portfolio_currency": portfolio_currency,
            "existing_shares": existing_shares,
            "existing_holding_value": existing_holding_value,
            "error": None,
        }

    async def _analyze_news_and_propose_node(self, state: PortfolioAgentState) -> Dict[str, Any]:
        """
        Retrieve stock-specific Zerodha Pulse news from Qdrant, synthesize sentiment and
        sizing against available capital / existing holdings, and prepare an HITL proposal.
        """
        quote = state["quote"]
        ticker = quote["ticker"]
        company_name = quote["company_name"]
        cash_balance = state["cash_balance"]
        portfolio_currency = state["portfolio_currency"]
        existing_shares = state["existing_shares"]
        existing_holding_value = state["existing_holding_value"]
        requested_intent = state.get("requested_intent", "analyze")
        user_amount = state.get("user_amount")
        discovery_notes = state.get("discovery_notes", "")

        # Retrieve targeted Zerodha Pulse news for this ticker/company from Qdrant
        base_sym = ticker.replace(".NS", "").replace(".BO", "")
        search_query = f"{company_name} {base_sym} stock news"
        raw_news = await self.qdrant_engine.search(search_query, top_k=6)
        relevant_news = [
            {
                "title": doc.get("title") or "Market News",
                "feed": doc.get("feed") or "Zerodha Pulse",
                "published_at": doc.get("published_at") or "",
                "url": doc.get("url") or "",
                "score": round(float(doc.get("score", 0.0)), 3),
                "text": doc.get("text", ""),
            }
            for doc in raw_news
            if float(doc.get("score", 0.0)) >= 0.25
        ]

        if not relevant_news and state.get("discovery_news"):
            relevant_news = state["discovery_news"][:4]

        news_block = (
            "\n\n".join(
                f"- [{n['feed']}] {n['title']} (Score: {n['score']}, Date: {n['published_at']})\n{n['text']}"
                for n in relevant_news
            )
            if relevant_news
            else "No direct headline mentioning this ticker was found in the last 5 days of Zerodha Pulse news."
        )

        prompt = (
            f"User Request: {state['user_request']}\n"
            f"Query Mode: {state.get('query_mode', 'specific_stock')}\n"
            f"Parsed Intent: {requested_intent}\n"
            f"User Requested Amount ({portfolio_currency}): {user_amount}\n\n"
            f"Live Market Data (via yfinance):\n"
            f"- Ticker: {ticker} ({company_name})\n"
            f"- Current Price: {quote['native_price']} {quote['native_currency']} "
            f"(~{quote['price_in_portfolio_currency']} {portfolio_currency})\n"
            f"- 1-Day Change: {quote['day_change_pct']}%\n"
            f"- 5-Day Change: {quote['five_day_change_pct']}%\n\n"
            f"Portfolio State:\n"
            f"- Available Cash Capital: {cash_balance:.2f} {portfolio_currency}\n"
            f"- Existing Holding in {ticker}: {existing_shares:.4f} shares (~{existing_holding_value:.2f} {portfolio_currency})\n\n"
            f"Retrieved 5-Day Zerodha Pulse News:\n{news_block}\n\n"
            f"Other Pulse Opportunities Noted: {discovery_notes or 'N/A'}\n\n"
            "Decide the trade proposal for Human-in-the-Loop (HITL) approval. Return ONLY valid JSON:\n"
            "{\n"
            '  "sentiment": "positive" | "negative" | "neutral",\n'
            '  "recommended_action": "BUY" | "SELL",\n'
            '  "suggested_amount": <number in portfolio_currency>,\n'
            '  "rationale": "<concise 2-4 sentence analyst thesis citing specific Zerodha Pulse headlines/dates, live price trend, and why X should be invested or Y sold. In discovery mode, also briefly mention the other Pulse opportunities if relevant.>"\n'
            "}\n"
            "Rules:\n"
            "- For BUY when cash > 0, propose X <= available cash (default ~10-20% of cash if user gave no amount, or use user_amount).\n"
            "- For SELL when news is clearly negative AND user holds the stock (or asked to sell), propose Y <= existing holding value.\n"
            "- If user has 0 holding in this stock, never propose SELL; evaluate BUY if cash > 0."
        )

        sentiment = "neutral"
        recommended_action = "SELL" if (requested_intent == "sell" and existing_holding_value > 0) else "BUY"
        suggested_amount = 0.0
        rationale = ""

        try:
            raw_resp = await llm.generate(
                [
                    {
                        "role": "system",
                        "content": (
                            "You are FinSight Agent's portfolio advisor agent for analysts and traders. "
                            "Ground your thesis in the retrieved Zerodha Pulse news and live yfinance quote. "
                            "Output strict JSON only."
                        ),
                    },
                    {"role": "user", "content": prompt},
                ],
                temperature=0.2,
                max_tokens=2048,
                json_mode=True,
            )
            parsed = _extract_json_block(raw_resp)
            s = str(parsed.get("sentiment") or "neutral").lower()
            if s in ("positive", "negative", "neutral"):
                sentiment = s
            act = str(parsed.get("recommended_action") or recommended_action).upper()
            if act in ("BUY", "SELL"):
                recommended_action = act
            suggested_amount = float(parsed.get("suggested_amount") or 0.0)
            rationale = str(parsed.get("rationale") or "").strip()
        except Exception as e:
            rationale = (
                f"Evaluated {ticker} at {quote['price_in_portfolio_currency']:.2f} {portfolio_currency} "
                f"({quote['day_change_pct']}% 1D, {quote['five_day_change_pct']}% 5D)."
            )
            print(f"⚠️ Portfolio LLM proposal fallback: {e}")

        if requested_intent == "sell":
            recommended_action = "SELL"
        elif requested_intent == "buy" and existing_holding_value <= 0:
            recommended_action = "BUY"

        if recommended_action == "BUY":
            if cash_balance <= 0:
                return {
                    "news_articles": relevant_news,
                    "sentiment": sentiment,
                    "recommended_action": "NONE",
                    "suggested_amount": 0.0,
                    "rationale": (
                        f"Available cash capital is 0 {portfolio_currency}. "
                        "Increase your capital in the Portfolio panel before buying."
                    ),
                    "status": "no_action",
                }
            if user_amount is not None and user_amount > 0:
                suggested_amount = min(user_amount, cash_balance)
            elif suggested_amount <= 0 or suggested_amount > cash_balance:
                suggested_amount = round(min(cash_balance, max(cash_balance * 0.15, min(cash_balance, 5000.0))), 2)
            suggested_amount = round(suggested_amount, 2)

        elif recommended_action == "SELL":
            if existing_holding_value <= 0:
                return {
                    "news_articles": relevant_news,
                    "sentiment": sentiment,
                    "recommended_action": "NONE",
                    "suggested_amount": 0.0,
                    "rationale": f"You do not hold any shares of {ticker} to sell.",
                    "status": "no_action",
                }
            if user_amount is not None and user_amount > 0:
                suggested_amount = min(user_amount, existing_holding_value)
            elif suggested_amount <= 0 or suggested_amount > existing_holding_value:
                suggested_amount = round(existing_holding_value * 0.5, 2)
            suggested_amount = round(suggested_amount, 2)

        if not rationale:
            rationale = (
                f"Based on {sentiment} market sentiment and a current price of "
                f"{quote['price_in_portfolio_currency']:.2f} {portfolio_currency}, "
                f"the agent proposes to {recommended_action} {suggested_amount:.2f} {portfolio_currency} of {ticker}."
            )

        if discovery_notes and discovery_notes.lower() not in rationale.lower():
            rationale = f"{rationale} Other Pulse highlights: {discovery_notes}"

        return {
            "news_articles": relevant_news,
            "sentiment": sentiment,
            "recommended_action": recommended_action,
            "suggested_amount": suggested_amount,
            "rationale": rationale,
            "status": "awaiting_approval",
        }

    def _human_approval_gate_node(self, state: PortfolioAgentState) -> Dict[str, Any]:
        """Pause graph execution via LangGraph interrupt() so the human can approve, reject, or adjust X/Y."""
        quote = state["quote"]
        price_in_base = float(quote["price_in_portfolio_currency"])
        suggested_amount = float(state["suggested_amount"])
        estimated_shares = round(suggested_amount / price_in_base, 6) if price_in_base > 0 else 0.0

        approval_payload = {
            "thread_id": state["thread_id"],
            "action": state["recommended_action"],
            "ticker": quote["ticker"],
            "company_name": quote["company_name"],
            "native_price": quote["native_price"],
            "native_currency": quote["native_currency"],
            "portfolio_currency": state["portfolio_currency"],
            "price_in_portfolio_currency": price_in_base,
            "fx_rate": quote["fx_rate"],
            "day_change_pct": quote["day_change_pct"],
            "five_day_change_pct": quote["five_day_change_pct"],
            "sentiment": state["sentiment"],
            "suggested_amount": suggested_amount,
            "estimated_shares": estimated_shares,
            "available_cash": state["cash_balance"],
            "existing_shares": state["existing_shares"],
            "existing_holding_value": state["existing_holding_value"],
            "rationale": state["rationale"],
            "news_highlights": state.get("news_articles", []),
        }

        decision = interrupt(approval_payload)
        return {"human_decision": decision}

    async def _execute_trade_node(self, state: PortfolioAgentState) -> Dict[str, Any]:
        """Execute an approved trade (using human-overridden X/Y if supplied) or log a rejection."""
        decision_obj = state.get("human_decision") or {}
        decision = str(decision_obj.get("decision", "reject")).lower()
        quote = state["quote"]
        portfolio_state = decision_obj.get("portfolio_state") or state.get("portfolio_state")

        custom_amount = decision_obj.get("amount")
        final_amount = float(custom_amount) if custom_amount is not None else float(state["suggested_amount"])

        try:
            loop = asyncio.get_running_loop()
            tx, updated_data = await loop.run_in_executor(
                None,
                lambda: execute_portfolio_trade(
                    action=state["recommended_action"],
                    ticker=quote["ticker"],
                    company_name=quote["company_name"],
                    amount=final_amount,
                    price_in_portfolio_currency=float(quote["price_in_portfolio_currency"]),
                    native_price=float(quote["native_price"]),
                    native_currency=quote["native_currency"],
                    suggested_amount=float(state["suggested_amount"]),
                    sentiment=state["sentiment"],
                    reason=state["rationale"],
                    decision=decision,
                    portfolio_data=portfolio_state,
                ),
            )
            snapshot = await loop.run_in_executor(None, lambda: get_portfolio_snapshot(updated_data))
            return {
                "execution_result": tx,
                "portfolio_snapshot": snapshot,
                "status": "rejected" if decision == "reject" else "executed",
                "error": None,
            }
        except Exception as e:
            snapshot = get_portfolio_snapshot(portfolio_state)
            return {
                "execution_result": None,
                "portfolio_snapshot": snapshot,
                "status": "error",
                "error": str(e),
            }

    async def propose(
        self,
        user_request: str,
        portfolio_state: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Run the LangGraph discovery/analysis workflow and pause at the HITL approval gate."""
        thread_id = str(uuid.uuid4())
        config = {"configurable": {"thread_id": thread_id}}
        initial_state: PortfolioAgentState = {
            "user_request": user_request,
            "thread_id": thread_id,
        }
        if portfolio_state is not None:
            initial_state["portfolio_state"] = portfolio_state

        result = await self.graph.ainvoke(initial_state, config=config)

        interrupts = result.get("__interrupt__") or []
        if interrupts:
            proposal = interrupts[0].value
            return {
                "status": "awaiting_approval",
                "thread_id": thread_id,
                "proposal": proposal,
            }

        return {
            "status": result.get("status", "error"),
            "thread_id": thread_id,
            "error": result.get("error"),
            "rationale": result.get("rationale"),
            "quote": result.get("quote"),
            "news_highlights": result.get("news_articles", []),
        }

    async def resume(
        self,
        thread_id: str,
        decision: Literal["approve", "reject"],
        amount: Optional[float] = None,
        proposal: Optional[Dict[str, Any]] = None,
        portfolio_state: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Resume a paused HITL graph thread (or stateless fallback proposal) with approve/reject and X/Y amount."""
        config = {"configurable": {"thread_id": thread_id}}
        resume_payload: Dict[str, Any] = {"decision": decision}
        if amount is not None:
            resume_payload["amount"] = float(amount)
        if portfolio_state is not None:
            resume_payload["portfolio_state"] = portfolio_state

        # Check if thread exists in local checkpointer; on stateless serverless workers another instance may serve /approve
        has_checkpoint = False
        try:
            snap = self.graph.get_state(config)
            has_checkpoint = bool(snap and (snap.next or snap.values))
        except Exception:
            has_checkpoint = False

        if has_checkpoint:
            result = await self.graph.ainvoke(Command(resume=resume_payload), config=config)
            return {
                "status": result.get("status", "executed"),
                "thread_id": thread_id,
                "error": result.get("error"),
                "transaction": result.get("execution_result"),
                "portfolio": result.get("portfolio_snapshot"),
            }

        if proposal:
            # Stateless HITL resume fallback using client-supplied proposal + portfolio_state
            fallback_state: PortfolioAgentState = {
                "thread_id": thread_id,
                "recommended_action": str(proposal.get("action") or "BUY").upper(),
                "suggested_amount": float(proposal.get("suggested_amount") or 0.0),
                "sentiment": str(proposal.get("sentiment") or "neutral"),
                "rationale": str(proposal.get("rationale") or ""),
                "portfolio_state": portfolio_state,
                "human_decision": resume_payload,
                "quote": {
                    "ticker": proposal.get("ticker", ""),
                    "company_name": proposal.get("company_name", proposal.get("ticker", "")),
                    "price_in_portfolio_currency": float(proposal.get("price_in_portfolio_currency") or 0.0),
                    "native_price": float(proposal.get("native_price") or 0.0),
                    "native_currency": str(proposal.get("native_currency") or "INR"),
                },
            }
            res = await self._execute_trade_node(fallback_state)
            return {
                "status": res.get("status", "executed"),
                "thread_id": thread_id,
                "error": res.get("error"),
                "transaction": res.get("execution_result"),
                "portfolio": res.get("portfolio_snapshot"),
            }

        raise ValueError(
            "Trade session expired or ran on a different server instance without proposal context. Please re-analyze the trade."
        )
