# FinSight Agent — Frontend

**FinSight Agent** is the web workspace for an **Agentic AI Financial Advisor & Portfolio Manager** built for equity analysts, portfolio managers, and active traders. Hybrid RAG over market news is one tool inside a broader LangGraph-orchestrated agentic system with live Yahoo Finance (`yfinance`) pricing and Human-in-the-Loop (HITL) portfolio execution.

## Features

- **Research & Advisory Chat (`/`)**: Query financial concepts, valuations, macro trends, technical trading setups, and recent market catalysts—rendered with full Markdown, GFM tables, and KaTeX LaTeX math.
- **Agentic Portfolio Manager (`/portfolio`)**:
  - Configure total capital (`XYZ`) and base currency (`INR` / `USD`).
  - Ask for specific stock trades (*"Buy Tech Mahindra"*) or open-ended market discovery (*"Suggest which stocks to buy right now and how much amount?"*).
  - **Human-in-the-Loop (HITL) Gate**: Review live `yfinance` pricing, 5-day Zerodha Pulse sentiment, and the agent's thesis—then **approve**, **reject**, or **override the suggested `X` (buy) or `Y` (sell) amount** before execution.
- **Suggested Analyst & Trader Prompts**: Quick-start prompts for equity valuation, trading setups, portfolio hedging, and central bank/macro outlook.
- **Collapsible Sidebar & Local History**: Responsive collapsible sidebar with multi-thread conversation history persisted in browser `localStorage` (no login required).
- **Voice Input**: Built-in audio recording and multilingual speech-to-text transcription support.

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
