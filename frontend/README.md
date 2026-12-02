# FinSight Agent — Frontend

**FinSight Agent** is the responsive web and mobile workspace for an **Agentic AI Financial Advisor & Portfolio Manager** built for equity analysts, portfolio managers, and active traders. It interfaces with the LangGraph multi-agent backend for autonomous research, tool execution (market news RAG, live Yahoo Finance quotes, portfolio state), and Human-in-the-Loop (HITL) trading.

## Features

- **Research & Advisory Chat (`/`)**:
  - Autonomous financial analysis with clear per-message telemetry (`Agent Reasoning`, `Market News RAG`, `Live Market Quote`, `Portfolio Summary`).
  - Full Markdown, GFM tables, and KaTeX LaTeX math rendering.
- **Persistent Agentic Portfolio Manager (`/portfolio`)**:
  - Auto-saves total capital (`XYZ`), base currency (`INR` / `USD`), cash balance, holdings, and HITL trade audit history in browser `localStorage` (`finsight_agent_portfolio_v1`) so portfolio state persists across page refreshes.
  - Re-values saved holdings with live `yfinance` pricing via `POST /portfolio/valuation` on every reload.
  - **Human-in-the-Loop (HITL) Gate**: Review live quotes, Zerodha Pulse news sentiment, and the agent's thesis—then **approve**, **reject**, or **override the suggested `X` (buy) or `Y` (sell) amount**.
- **Android & Mobile Responsive Interface**:
  - Uses `100dvh`, `viewport-fit=cover`, and `interactive-widget=resizes-content` for clean Android Chrome soft-keyboard handling.
  - Touch-friendly drawer navigation, mobile delete controls, stacked mobile forms, scrollable Markdown tables, and mobile holding cards (`md:hidden`) alongside desktop tables.
- **Collapsible Sidebar, Local History & Voice Input**: Multi-thread chat history persisted in `localStorage` with built-in audio recording and transcription.

## Tech Stack

- Vite + React + TypeScript
- shadcn/ui + Tailwind CSS + `framer-motion` + `next-themes` (Light/Dark theme toggle & spring transitions)
- `recharts` (Portfolio cash & equity allocation breakdown chart)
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
