# FinSight Agent — Frontend

**FinSight Agent** is the responsive web & mobile workspace for an **Agentic AI Financial Advisor & Portfolio Manager** built for equity analysts, portfolio managers, and active traders. Rather than running RAG on every message, the LangGraph backend treats Hybrid RAG as an **on-demand tool** alongside live Yahoo Finance (`yfinance`) quotes, portfolio context, and direct financial reasoning.

## Features

- **Agentic Research Chat (`/`) with Tool Telemetry**:
  - Conceptual finance, valuation math, and trading strategy queries are answered directly (`Direct Reasoning (No RAG)` badge).
  - Market-news and live-quote questions dynamically invoke **Market News RAG** (5-day Zerodha Pulse via Qdrant Cloud Inference + BM25), **Live Quote (`yfinance`)**, or **Portfolio State** tools, displayed as per-message badges.
  - Full Markdown, GFM tables, and KaTeX LaTeX math rendering.
- **Persistent Agentic Portfolio Manager (`/portfolio`)**:
  - Auto-saves total capital (`XYZ`), base currency (`INR` / `USD`), cash balance, holdings, and HITL trade audit history in browser `localStorage` (`finsight_agent_portfolio_v1`) so user portfolio data persists across page refreshes and serverless cold starts.
  - Re-values saved holdings with live `yfinance` pricing via `POST /portfolio/valuation` on every reload.
  - **Human-in-the-Loop (HITL) Gate**: Review live quotes, Zerodha Pulse news sentiment, and the agent's thesis—then **approve**, **reject**, or **override the suggested `X` (buy) or `Y` (sell) amount**.
- **Android & Mobile Responsive Interface**:
  - Uses `100dvh`, `viewport-fit=cover`, and `interactive-widget=resizes-content` for clean Android Chrome soft-keyboard handling.
  - Touch-friendly drawer navigation, mobile delete buttons, stacked mobile forms, scrollable Markdown tables, and dedicated mobile holding cards (`md:hidden`) alongside desktop tables.
- **Collapsible Sidebar, Local History & Voice Input**: Multi-thread chat history in `localStorage` and built-in audio recording/transcription.

## Tech Stack

- Vite + React + TypeScript
- shadcn/ui + Tailwind CSS
- `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex`, `katex`

## Local Setup

```sh
# Install dependencies
npm install

# Start the development server
npm run dev
```

### Environment Variables

By default, the frontend connects to the deployed backend (`https://finance-advisor-agent-pi.vercel.app`). Create a `.env` file in `frontend/` if you want to point to a local or custom backend:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

## Build

```sh
npm run build
```
