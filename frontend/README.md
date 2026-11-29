# FinSight RAG — Frontend

**FinSight RAG** is the web interface for a financial intelligence and market advisory RAG workspace built for equity analysts, portfolio managers, and active traders.

## Features

- **Financial Research Chat**: Query earnings filings, valuation frameworks, macro trends, portfolio risk, and technical trading setups.
- **Suggested Analyst & Trader Prompts**: Quick-start prompts covering equity valuation, trading setups, portfolio hedging, and central bank/macro outlook.
- **Local Conversation History**: Multi-thread conversation management stored directly in browser `localStorage` with instant switching and deletion (no login required).
- **Voice Input**: Built-in audio recording and multilingual speech-to-text transcription support.
- **Institutional Finance Theme**: Clean navy/cobalt visual system styled for financial analysis workflows.

## Tech Stack

- Vite
- TypeScript
- React
- shadcn/ui
- Tailwind CSS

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
