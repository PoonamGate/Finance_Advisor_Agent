export interface StoredHolding {
  ticker: string;
  company_name: string;
  shares: number;
  avg_buy_price: number;
  native_currency: string;
  invested_amount: number;
  updated_at?: string;
}

export interface StoredTransaction {
  id: string;
  timestamp: string;
  action: "BUY" | "SELL";
  status: "executed" | "rejected";
  ticker: string;
  company_name: string;
  suggested_amount: number;
  approved_amount: number;
  price_in_portfolio_currency: number;
  native_price: number;
  native_currency: string;
  shares: number;
  sentiment: string;
  reason: string;
}

export interface StoredPortfolioState {
  currency: string;
  initial_capital: number;
  cash_balance: number;
  holdings: Record<string, StoredHolding>;
  transactions: StoredTransaction[];
}

const PORTFOLIO_STORAGE_KEY = "finsight_agent_portfolio_v1";

export function toStoredPortfolioState(snapshot: {
  currency?: string;
  initial_capital?: number;
  cash_balance?: number;
  holdings?: Record<string, StoredHolding> | Array<StoredHolding>;
  transactions?: StoredTransaction[];
}): StoredPortfolioState {
  const holdingsMap: Record<string, StoredHolding> = {};
  if (Array.isArray(snapshot.holdings)) {
    for (const h of snapshot.holdings) {
      if (!h || !h.ticker || Number(h.shares) <= 0) continue;
      holdingsMap[h.ticker] = {
        ticker: h.ticker,
        company_name: h.company_name || h.ticker,
        shares: Number(h.shares),
        avg_buy_price: Number(h.avg_buy_price || 0),
        native_currency: h.native_currency || "INR",
        invested_amount: Number(h.invested_amount || 0),
        updated_at: h.updated_at,
      };
    }
  } else if (snapshot.holdings && typeof snapshot.holdings === "object") {
    for (const [k, h] of Object.entries(snapshot.holdings)) {
      if (!h || Number(h.shares) <= 0) continue;
      const ticker = h.ticker || k;
      holdingsMap[ticker] = {
        ticker,
        company_name: h.company_name || ticker,
        shares: Number(h.shares),
        avg_buy_price: Number(h.avg_buy_price || 0),
        native_currency: h.native_currency || "INR",
        invested_amount: Number(h.invested_amount || 0),
        updated_at: h.updated_at,
      };
    }
  }

  return {
    currency: (snapshot.currency || "INR").toUpperCase(),
    initial_capital: Number(snapshot.initial_capital ?? 100000),
    cash_balance: Number(snapshot.cash_balance ?? 100000),
    holdings: holdingsMap,
    transactions: Array.isArray(snapshot.transactions) ? snapshot.transactions : [],
  };
}

export function loadStoredPortfolio(): StoredPortfolioState | null {
  try {
    const raw = localStorage.getItem(PORTFOLIO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return toStoredPortfolioState(parsed);
  } catch {
    return null;
  }
}

export function saveStoredPortfolio(snapshot: {
  currency?: string;
  initial_capital?: number;
  cash_balance?: number;
  holdings?: Record<string, StoredHolding> | Array<StoredHolding>;
  transactions?: StoredTransaction[];
}): StoredPortfolioState {
  const normalized = toStoredPortfolioState(snapshot);
  try {
    localStorage.setItem(PORTFOLIO_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
  return normalized;
}
