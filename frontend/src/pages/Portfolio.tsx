import { useState, useEffect, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip as RechartsTooltip,
} from "recharts";
import { ChatHeader } from "@/components/ChatHeader";
import { ChatSidebar } from "@/components/ChatSidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { API_BASE } from "@/lib/api";
import {
  loadStoredPortfolio,
  saveStoredPortfolio,
  toStoredPortfolioState,
  type StoredPortfolioState,
} from "@/lib/portfolioStorage";
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Sparkles,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Loader2,
  ArrowUpRight,
  ArrowDownRight,
  Database,
  Banknote,
  BarChart3,
  PieChart as PieChartIcon,
} from "lucide-react";

interface Holding {
  ticker: string;
  company_name: string;
  shares: number;
  avg_buy_price: number;
  current_price: number;
  native_price: number;
  native_currency: string;
  invested_amount: number;
  current_value: number;
  unrealized_pnl: number;
  unrealized_pnl_pct: number;
  day_change_pct: number;
  updated_at?: string;
}

interface Transaction {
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

interface PortfolioSnapshot {
  currency: string;
  initial_capital: number;
  cash_balance: number;
  invested_value: number;
  holdings_market_value: number;
  total_portfolio_value: number;
  unrealized_pnl: number;
  unrealized_pnl_pct: number;
  holdings: Holding[];
  transactions: Transaction[];
}

interface NewsHighlight {
  title: string;
  feed: string;
  published_at: string;
  url: string;
  score: number;
}

interface TradeProposal {
  thread_id: string;
  action: "BUY" | "SELL";
  ticker: string;
  company_name: string;
  native_price: number;
  native_currency: string;
  portfolio_currency: string;
  price_in_portfolio_currency: number;
  fx_rate: number;
  day_change_pct: number;
  five_day_change_pct: number;
  sentiment: "positive" | "negative" | "neutral";
  suggested_amount: number;
  estimated_shares: number;
  available_cash: number;
  existing_shares: number;
  existing_holding_value: number;
  rationale: string;
  news_highlights: NewsHighlight[];
}

const formatMoney = (value: number, currency: string = "INR") => {
  const symbol = currency === "USD" ? "$" : currency === "INR" ? "₹" : `${currency} `;
  return `${symbol}${value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

function buildSnapshotFromStored(stored: StoredPortfolioState): PortfolioSnapshot {
  let invested = 0;
  let marketValue = 0;
  const holdings: Holding[] = Object.values(stored.holdings).map((h) => {
    const val = h.shares * h.avg_buy_price;
    invested += h.invested_amount;
    marketValue += val;
    return {
      ticker: h.ticker,
      company_name: h.company_name,
      shares: h.shares,
      avg_buy_price: h.avg_buy_price,
      current_price: h.avg_buy_price,
      native_price: h.avg_buy_price,
      native_currency: h.native_currency,
      invested_amount: h.invested_amount,
      current_value: val,
      unrealized_pnl: val - h.invested_amount,
      unrealized_pnl_pct: h.invested_amount > 0 ? ((val - h.invested_amount) / h.invested_amount) * 100 : 0,
      day_change_pct: 0,
      updated_at: h.updated_at,
    };
  });
  const totalPnl = marketValue - invested;
  return {
    currency: stored.currency,
    initial_capital: stored.initial_capital,
    cash_balance: stored.cash_balance,
    invested_value: invested,
    holdings_market_value: marketValue,
    total_portfolio_value: stored.cash_balance + marketValue,
    unrealized_pnl: totalPnl,
    unrealized_pnl_pct: invested > 0 ? (totalPnl / invested) * 100 : 0,
    holdings,
    transactions: stored.transactions,
  };
}

const Portfolio = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const initialStored = loadStoredPortfolio();
  const [portfolio, setPortfolio] = useState<PortfolioSnapshot | null>(
    initialStored ? buildSnapshotFromStored(initialStored) : null
  );
  const [loadingPortfolio, setLoadingPortfolio] = useState(true);

  // Capital setup form
  const [capitalInput, setCapitalInput] = useState(
    initialStored ? String(initialStored.initial_capital) : "100000"
  );
  const [currencyInput, setCurrencyInput] = useState(initialStored?.currency || "INR");
  const [resetHoldings, setResetHoldings] = useState(false);
  const [updatingCapital, setUpdatingCapital] = useState(false);

  // Agentic HITL state
  const [agentQuery, setAgentQuery] = useState("");
  const [proposing, setProposing] = useState(false);
  const [approving, setApproving] = useState(false);
  const [pendingProposal, setPendingProposal] = useState<TradeProposal | null>(null);
  const [overrideAmount, setOverrideAmount] = useState("");
  const [agentNotice, setAgentNotice] = useState<string | null>(null);

  const { toast } = useToast();

  const applyAndSavePortfolio = useCallback((snapshot: PortfolioSnapshot) => {
    setPortfolio(snapshot);
    setCapitalInput(String(snapshot.initial_capital));
    setCurrencyInput(snapshot.currency || "INR");
    saveStoredPortfolio(snapshot);
  }, []);

  const getCurrentStoredState = useCallback((): StoredPortfolioState | null => {
    if (portfolio) return toStoredPortfolioState(portfolio);
    return loadStoredPortfolio();
  }, [portfolio]);

  const fetchPortfolio = useCallback(async () => {
    setLoadingPortfolio(true);
    const saved = loadStoredPortfolio();
    if (saved) {
      setPortfolio((prev) => prev || buildSnapshotFromStored(saved));
    }

    try {
      const res = saved
        ? await fetch(`${API_BASE}/portfolio/valuation`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ portfolio_state: saved }),
          })
        : await fetch(`${API_BASE}/portfolio`);

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as PortfolioSnapshot;
      applyAndSavePortfolio(data);
    } catch (error: unknown) {
      toast({
        title: "Failed to refresh live prices",
        description:
          error instanceof Error
            ? `${error.message}. Showing locally saved portfolio state.`
            : "Could not reach backend.",
        variant: "destructive",
      });
    } finally {
      setLoadingPortfolio(false);
    }
  }, [applyAndSavePortfolio, toast]);

  useEffect(() => {
    fetchPortfolio();
  }, [fetchPortfolio]);

  const handleUpdateCapital = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(capitalInput);
    if (!Number.isFinite(parsed) || parsed < 0) {
      toast({
        title: "Invalid capital",
        description: "Please enter a non-negative number for total capital.",
        variant: "destructive",
      });
      return;
    }

    setUpdatingCapital(true);
    try {
      const currentStored = getCurrentStoredState();
      const res = await fetch(`${API_BASE}/portfolio/capital`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          total_capital: parsed,
          currency: currencyInput,
          reset_holdings: resetHoldings,
          ...(currentStored ? { portfolio_state: currentStored } : {}),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as PortfolioSnapshot;
      applyAndSavePortfolio(data);
      setResetHoldings(false);
      toast({
        title: "Capital Saved",
        description: `Portfolio capital set to ${formatMoney(data.initial_capital, data.currency)} and saved.`,
      });
    } catch (error: unknown) {
      toast({
        title: "Capital update failed",
        description: error instanceof Error ? error.message : "Failed to update capital.",
        variant: "destructive",
      });
    } finally {
      setUpdatingCapital(false);
    }
  };

  const handleProposeTrade = async (queryText?: string) => {
    const query = (queryText ?? agentQuery).trim();
    if (!query) return;

    setProposing(true);
    setPendingProposal(null);
    setAgentNotice(null);

    try {
      const currentStored = getCurrentStoredState();
      const res = await fetch(`${API_BASE}/portfolio/agent/propose`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          ...(currentStored ? { portfolio_state: currentStored } : {}),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${res.status}`);
      }

      const data = await res.json();
      if (data.status === "awaiting_approval" && data.proposal) {
        const prop = data.proposal as TradeProposal;
        setPendingProposal(prop);
        setOverrideAmount(String(prop.suggested_amount));
      } else {
        setAgentNotice(data.error || data.rationale || "No trade action proposed.");
      }
    } catch (error: unknown) {
      toast({
        title: "Portfolio Agent Error",
        description: error instanceof Error ? error.message : "Failed to analyze trade.",
        variant: "destructive",
      });
    } finally {
      setProposing(false);
    }
  };

  const handleDecision = async (decision: "approve" | "reject") => {
    if (!pendingProposal) return;

    let amountToSend: number | undefined;
    if (decision === "approve") {
      const parsed = Number(overrideAmount);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        toast({
          title: "Invalid Amount",
          description: "Please enter a valid positive amount before approving.",
          variant: "destructive",
        });
        return;
      }
      amountToSend = parsed;
    }

    setApproving(true);
    try {
      const currentStored = getCurrentStoredState();
      const res = await fetch(`${API_BASE}/portfolio/agent/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          thread_id: pendingProposal.thread_id,
          decision,
          amount: amountToSend,
          proposal: pendingProposal,
          ...(currentStored ? { portfolio_state: currentStored } : {}),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${res.status}`);
      }

      const data = await res.json();
      if (data.error) {
        toast({
          title: "Trade Validation Failed",
          description: data.error,
          variant: "destructive",
        });
        return;
      }

      if (data.portfolio) {
        applyAndSavePortfolio(data.portfolio as PortfolioSnapshot);
      } else {
        await fetchPortfolio();
      }

      const tx = data.transaction as Transaction | undefined;
      if (decision === "approve" && tx) {
        toast({
          title: `${tx.action} Executed & Saved`,
          description: `${tx.action} ${formatMoney(tx.approved_amount, pendingProposal.portfolio_currency)} of ${tx.ticker} (${tx.shares.toFixed(4)} shares).`,
        });
        setAgentNotice(
          `Executed ${tx.action} of ${formatMoney(tx.approved_amount, pendingProposal.portfolio_currency)} in ${tx.ticker} (${tx.shares.toFixed(4)} shares).`
        );
      } else {
        toast({
          title: "Proposal Rejected",
          description: `Declined ${pendingProposal.action} proposal for ${pendingProposal.ticker}. Portfolio unchanged.`,
        });
        setAgentNotice(`Rejected ${pendingProposal.action} proposal for ${pendingProposal.ticker}.`);
      }
      setPendingProposal(null);
      setAgentQuery("");
    } catch (error: unknown) {
      toast({
        title: "Approval Failed",
        description: error instanceof Error ? error.message : "Could not process decision.",
        variant: "destructive",
      });
    } finally {
      setApproving(false);
    }
  };

  const currency = portfolio?.currency || "INR";
  const parsedOverride = Number(overrideAmount);
  const dynamicShares =
    pendingProposal &&
    pendingProposal.price_in_portfolio_currency > 0 &&
    Number.isFinite(parsedOverride) &&
    parsedOverride > 0
      ? parsedOverride / pendingProposal.price_in_portfolio_currency
      : 0;

  const allocationData = useMemo(() => {
    if (!portfolio) return [];
    const items: Array<{ name: string; value: number; color: string }> = [];
    const palette = ["#2563eb", "#0ea5e9", "#f59e0b", "#10b981", "#8b5cf6", "#ec4899"];
    if (portfolio.cash_balance > 0) {
      items.push({
        name: "Cash",
        value: Math.round(portfolio.cash_balance * 100) / 100,
        color: "#64748b",
      });
    }
    portfolio.holdings.forEach((h, idx) => {
      if (h.current_value > 0) {
        items.push({
          name: h.ticker.replace(/\.(NS|BO)$/i, ""),
          value: Math.round(h.current_value * 100) / 100,
          color: palette[idx % palette.length],
        });
      }
    });
    return items;
  }, [portfolio]);

  return (
    <div className="h-[100dvh] flex bg-background overflow-hidden">
      <ChatSidebar
        isOpen={sidebarOpen}
        isCollapsed={sidebarCollapsed}
        onClose={() => setSidebarOpen(false)}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <ChatHeader
          onToggleSidebar={() => setSidebarOpen(true)}
          isSidebarCollapsed={sidebarCollapsed}
          onToggleSidebarCollapse={() => setSidebarCollapsed((prev) => !prev)}
        />

        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-4 sm:p-6 bg-grid-subtle">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-6xl mx-auto space-y-4 sm:space-y-6 pb-8"
          >
            {/* Page Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
                    <span className="h-8 w-8 rounded-lg bg-cobalt/10 text-cobalt flex items-center justify-center shrink-0">
                      <Wallet className="h-4 w-4 sm:h-5 sm:w-5" />
                    </span>
                    <span className="truncate">AI Portfolio Manager (HITL)</span>
                  </h2>
                  <Badge
                    variant="outline"
                    className="text-[11px] gap-1.5 font-normal bg-card/80 backdrop-blur-xs"
                  >
                    <Database className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                    Auto-saved
                  </Badge>
                </div>
                <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                  Agentic portfolio advisor combining live Yahoo Finance pricing, Zerodha Pulse news intelligence, and Human-in-the-Loop approval.
                </p>
              </div>
              <motion.div whileTap={{ scale: 0.97 }} className="w-full sm:w-auto shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={fetchPortfolio}
                  disabled={loadingPortfolio}
                  className="gap-2 w-full sm:w-auto bg-card/90 backdrop-blur-xs hover:border-cobalt/50"
                >
                  <RefreshCw className={`h-4 w-4 ${loadingPortfolio ? "animate-spin" : ""}`} />
                  Refresh Live Prices
                </Button>
              </motion.div>
            </div>

            {/* Summary KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {[
                {
                  label: "Total Portfolio Value",
                  value: portfolio ? formatMoney(portfolio.total_portfolio_value, currency) : "—",
                  sub: `Budget: ${portfolio ? formatMoney(portfolio.initial_capital, currency) : "—"}`,
                  accent: "border-t-cobalt",
                  valueClass: "",
                  icon: Wallet,
                },
                {
                  label: "Available Cash",
                  value: portfolio ? formatMoney(portfolio.cash_balance, currency) : "—",
                  sub: "Ready for deployment",
                  accent: "border-t-sky-500",
                  valueClass: "text-cobalt",
                  icon: Banknote,
                },
                {
                  label: "Invested Value",
                  value: portfolio ? formatMoney(portfolio.holdings_market_value, currency) : "—",
                  sub: `Basis: ${portfolio ? formatMoney(portfolio.invested_value, currency) : "—"}`,
                  accent: "border-t-amber-500",
                  valueClass: "",
                  icon: BarChart3,
                },
                {
                  label: "Unrealized P&L",
                  value: portfolio
                    ? `${portfolio.unrealized_pnl >= 0 ? "+" : ""}${formatMoney(
                        portfolio.unrealized_pnl,
                        currency
                      )}`
                    : "—",
                  sub: portfolio
                    ? `${portfolio.unrealized_pnl_pct >= 0 ? "+" : ""}${portfolio.unrealized_pnl_pct.toFixed(
                        2
                      )}% return`
                    : "—",
                  accent:
                    (portfolio?.unrealized_pnl || 0) >= 0
                      ? "border-t-emerald-500"
                      : "border-t-destructive",
                  valueClass:
                    (portfolio?.unrealized_pnl || 0) >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-destructive",
                  icon: (portfolio?.unrealized_pnl || 0) >= 0 ? TrendingUp : TrendingDown,
                },
              ].map((kpi, idx) => {
                const KpiIcon = kpi.icon;
                return (
                  <motion.div
                    key={kpi.label}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: idx * 0.05 }}
                    whileHover={{ y: -2 }}
                  >
                    <Card className={`border-t-2 ${kpi.accent} glass-panel transition-shadow hover:shadow-md`}>
                      <CardHeader className="p-3.5 sm:p-5 pb-1 sm:pb-2">
                        <div className="flex items-center justify-between gap-2">
                          <CardDescription className="text-xs truncate">{kpi.label}</CardDescription>
                          <KpiIcon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        </div>
                        <CardTitle className={`text-lg sm:text-2xl truncate ${kpi.valueClass}`}>
                          {kpi.value}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="p-3.5 pt-0 sm:p-5 sm:pt-0 text-[11px] sm:text-xs text-muted-foreground truncate">
                        {kpi.sub}
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}
            </div>

            {/* Capital Configuration + Agentic Trade Request */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
              {/* Total Capital Setup */}
              <Card>
                <CardHeader className="p-4 sm:p-6 pb-3">
                  <CardTitle className="text-base">Capital Configuration</CardTitle>
                  <CardDescription className="text-xs sm:text-sm">
                    Set your total capital (XYZ) and base currency
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
                  <form onSubmit={handleUpdateCapital} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="capitalInput">Total Capital</Label>
                      <Input
                        id="capitalInput"
                        type="number"
                        step="any"
                        min="0"
                        value={capitalInput}
                        onChange={(e) => setCapitalInput(e.target.value)}
                        placeholder="e.g. 100000"
                        className="text-base sm:text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="currencySelect">Portfolio Currency</Label>
                      <select
                        id="currencySelect"
                        value={currencyInput}
                        onChange={(e) => setCurrencyInput(e.target.value)}
                        className="w-full h-10 rounded-md border border-input bg-background px-3 text-base sm:text-sm"
                      >
                        <option value="INR">INR (₹)</option>
                        <option value="USD">USD ($)</option>
                      </select>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={resetHoldings}
                        onChange={(e) => setResetHoldings(e.target.checked)}
                        className="rounded border-input h-4 w-4"
                      />
                      <span>Reset existing holdings &amp; transaction history</span>
                    </label>
                    <Button type="submit" className="w-full" disabled={updatingCapital}>
                      {updatingCapital ? "Saving..." : "Update Capital"}
                    </Button>
                  </form>
                </CardContent>
              </Card>

              {/* LangGraph Agentic AI Trade Advisor */}
              <Card className="lg:col-span-2">
                <CardHeader className="p-4 sm:p-6 pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-cobalt shrink-0" />
                    Agentic Trade Advisor (HITL)
                  </CardTitle>
                  <CardDescription className="text-xs sm:text-sm">
                    Ask to buy, sell, or discover a stock. The agent fetches live yfinance prices, checks Zerodha Pulse news sentiment when relevant, and pauses for your approval (with editable X/Y amount).
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0 space-y-4">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleProposeTrade();
                    }}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <Input
                      value={agentQuery}
                      onChange={(e) => setAgentQuery(e.target.value)}
                      placeholder="e.g., Buy RELIANCE, Invest in NVDA, or Suggest stocks..."
                      disabled={proposing}
                      className="text-base sm:text-sm"
                    />
                    <Button
                      type="submit"
                      disabled={proposing || !agentQuery.trim()}
                      className="shrink-0 w-full sm:w-auto"
                    >
                      {proposing ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Analyzing...
                        </>
                      ) : (
                        "Analyze & Propose"
                      )}
                    </Button>
                  </form>

                  <div className="flex flex-wrap gap-2">
                    {[
                      "Suggest which stocks to buy right now and how much amount?",
                      "Buy Tech Mahindra",
                      "Should I invest in NVDA based on news?",
                      "Buy TCS with 15000",
                    ].map((preset) => (
                      <Button
                        key={preset}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-auto py-1.5 px-2.5 text-xs whitespace-normal text-left leading-snug"
                        onClick={() => {
                          setAgentQuery(preset);
                          handleProposeTrade(preset);
                        }}
                        disabled={proposing}
                      >
                        {preset}
                      </Button>
                    ))}
                  </div>

                  {agentNotice && !pendingProposal && (
                    <div className="rounded-lg border bg-muted/40 p-3 text-sm text-foreground break-words">
                      {agentNotice}
                    </div>
                  )}

                  {/* HITL Approval Gate Card */}
                  <AnimatePresence mode="wait">
                    {pendingProposal && (
                      <motion.div
                        key={pendingProposal.thread_id}
                        initial={{ opacity: 0, y: 12, scale: 0.985 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -8, scale: 0.98 }}
                        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                        className={`rounded-xl border-2 bg-card p-3.5 sm:p-4 space-y-4 shadow-md ${
                          pendingProposal.action === "BUY"
                            ? "border-emerald-500/45 shadow-emerald-500/5"
                            : "border-destructive/45 shadow-destructive/5"
                        }`}
                      >
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 sm:gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                            <Badge
                              variant={pendingProposal.action === "BUY" ? "default" : "destructive"}
                              className={
                                pendingProposal.action === "BUY"
                                  ? "bg-emerald-600 hover:bg-emerald-700"
                                  : ""
                              }
                            >
                              PROPOSED {pendingProposal.action}
                            </Badge>
                            <Badge variant="outline" className="capitalize">
                              Sentiment: {pendingProposal.sentiment}
                            </Badge>
                            <span className="font-bold text-sm sm:text-base break-words">
                              {pendingProposal.ticker} — {pendingProposal.company_name}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                            Live: {formatMoney(pendingProposal.native_price, pendingProposal.native_currency)}
                            {pendingProposal.native_currency !== pendingProposal.portfolio_currency && (
                              <> ({formatMoney(pendingProposal.price_in_portfolio_currency, pendingProposal.portfolio_currency)})</>
                            )}
                            {" · "}
                            1D:{" "}
                            <span
                              className={
                                pendingProposal.day_change_pct >= 0 ? "text-emerald-600" : "text-destructive"
                              }
                            >
                              {pendingProposal.day_change_pct >= 0 ? "+" : ""}
                              {pendingProposal.day_change_pct}%
                            </span>
                            {" · "}
                            5D: {pendingProposal.five_day_change_pct >= 0 ? "+" : ""}
                            {pendingProposal.five_day_change_pct}%
                          </p>
                        </div>

                        <div className="text-left sm:text-right text-xs text-muted-foreground space-y-0.5 shrink-0">
                          <div>
                            Available Cash:{" "}
                            <span className="font-medium text-foreground">
                              {formatMoney(pendingProposal.available_cash, pendingProposal.portfolio_currency)}
                            </span>
                          </div>
                          <div>
                            Existing Holding:{" "}
                            <span className="font-medium text-foreground">
                              {formatMoney(
                                pendingProposal.existing_holding_value,
                                pendingProposal.portfolio_currency
                              )}
                            </span>{" "}
                            ({pendingProposal.existing_shares.toFixed(4)} sh)
                          </div>
                        </div>
                      </div>

                      <div className="rounded-lg bg-muted/50 p-3 text-xs sm:text-sm leading-relaxed break-words">
                        <span className="font-semibold">Agent Thesis: </span>
                        {pendingProposal.rationale}
                      </div>

                      {pendingProposal.news_highlights?.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                            Retrieved Zerodha Pulse Context
                          </div>
                          <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                            {pendingProposal.news_highlights.slice(0, 4).map((item, idx) => (
                              <div
                                key={idx}
                                className="text-xs flex items-center justify-between gap-2 rounded border px-2.5 py-1.5 bg-background min-w-0"
                              >
                                <span className="truncate min-w-0 flex-1">
                                  <span className="font-medium">{item.title}</span>{" "}
                                  <span className="text-muted-foreground">({item.feed})</span>
                                </span>
                                {item.url && (
                                  <a
                                    href={item.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-cobalt shrink-0 hover:underline flex items-center gap-0.5"
                                  >
                                    Link <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Human Override X/Y Amount + Approve / Reject */}
                      <div className="border-t pt-4 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                          <div className="space-y-1.5">
                            <Label htmlFor="overrideAmount">
                              {pendingProposal.action === "BUY"
                                ? `Investment Amount X (${pendingProposal.portfolio_currency})`
                                : `Sell Amount Y (${pendingProposal.portfolio_currency})`}
                            </Label>
                            <Input
                              id="overrideAmount"
                              type="number"
                              step="any"
                              min="0"
                              value={overrideAmount}
                              onChange={(e) => setOverrideAmount(e.target.value)}
                              className="text-base sm:text-sm"
                            />
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {pendingProposal.action === "BUY" ? (
                                <>
                                  {[0.1, 0.25, 0.5, 1].map((pct) => (
                                    <Button
                                      key={pct}
                                      type="button"
                                      variant="secondary"
                                      size="sm"
                                      className="h-7 px-2.5 text-[11px]"
                                      onClick={() =>
                                        setOverrideAmount(
                                          String(
                                            Math.round(pendingProposal.available_cash * pct * 100) / 100
                                          )
                                        )
                                      }
                                    >
                                      {pct === 1 ? "Max Cash" : `${pct * 100}% Cash`}
                                    </Button>
                                  ))}
                                </>
                              ) : (
                                <>
                                  {[0.25, 0.5, 1].map((pct) => (
                                    <Button
                                      key={pct}
                                      type="button"
                                      variant="secondary"
                                      size="sm"
                                      className="h-7 px-2.5 text-[11px]"
                                      onClick={() =>
                                        setOverrideAmount(
                                          String(
                                            Math.round(
                                              pendingProposal.existing_holding_value * pct * 100
                                            ) / 100
                                          )
                                        )
                                      }
                                    >
                                      {pct === 1 ? "Sell All" : `Sell ${pct * 100}%`}
                                    </Button>
                                  ))}
                                </>
                              )}
                            </div>
                          </div>

                          <div className="text-xs text-muted-foreground space-y-1 pb-1 sm:pb-2">
                            <div>
                              Agent Suggested:{" "}
                              <span className="font-semibold text-foreground">
                                {formatMoney(
                                  pendingProposal.suggested_amount,
                                  pendingProposal.portfolio_currency
                                )}
                              </span>
                            </div>
                            <div>
                              Estimated Shares at Current Price:{" "}
                              <span className="font-semibold text-foreground">
                                {dynamicShares.toFixed(6)} shares
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => handleDecision("reject")}
                            disabled={approving}
                            className="gap-1.5 text-destructive hover:text-destructive w-full sm:w-auto"
                          >
                            <XCircle className="h-4 w-4" />
                            Reject Trade
                          </Button>
                          <Button
                            type="button"
                            onClick={() => handleDecision("approve")}
                            disabled={approving}
                            className="gap-1.5 bg-cobalt hover:bg-cobalt-light text-white w-full sm:w-auto"
                          >
                            {approving ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-4 w-4" />
                            )}
                            Approve &amp; Execute {pendingProposal.action}
                          </Button>
                        </div>
                      </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </CardContent>
              </Card>
            </div>

            {/* Portfolio Allocation Visualization (when holdings exist) */}
            {portfolio && portfolio.holdings.length > 0 && allocationData.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
              >
                <Card className="glass-panel">
                  <CardHeader className="p-4 sm:p-6 pb-2">
                    <CardTitle className="text-base flex items-center gap-2">
                      <PieChartIcon className="h-4 w-4 text-cobalt shrink-0" />
                      Portfolio Allocation Breakdown
                    </CardTitle>
                    <CardDescription className="text-xs sm:text-sm">
                      Live weight across cash reserve and active equity positions
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-4 pt-2 sm:p-6 sm:pt-2">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                      <div className="h-52 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={allocationData}
                              dataKey="value"
                              nameKey="name"
                              innerRadius={52}
                              outerRadius={82}
                              paddingAngle={2}
                            >
                              {allocationData.map((entry, idx) => (
                                <Cell key={idx} fill={entry.color} stroke="transparent" />
                              ))}
                            </Pie>
                            <RechartsTooltip
                              formatter={(value: number) => formatMoney(Number(value), currency)}
                              contentStyle={{
                                borderRadius: "0.75rem",
                                fontSize: "12px",
                                borderColor: "hsl(var(--border))",
                                backgroundColor: "hsl(var(--card))",
                                color: "hsl(var(--foreground))",
                              }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="space-y-2">
                        {allocationData.map((item) => {
                          const total = portfolio.total_portfolio_value || 1;
                          const pct = ((item.value / total) * 100).toFixed(1);
                          return (
                            <div
                              key={item.name}
                              className="flex items-center justify-between gap-2 text-xs sm:text-sm rounded-lg border border-border/60 bg-background/60 px-3 py-2"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="h-2.5 w-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: item.color }}
                                />
                                <span className="font-medium truncate">{item.name}</span>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="font-semibold">
                                  {formatMoney(item.value, currency)}
                                </span>{" "}
                                <span className="text-xs text-muted-foreground">({pct}%)</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            )}

            {/* Holdings Section (Responsive Mobile Cards + Desktop Table) */}
            <Card>
              <CardHeader className="p-4 sm:p-6 pb-3">
                <CardTitle className="text-base">Current Holdings</CardTitle>
                <CardDescription className="text-xs sm:text-sm">
                  Live valuation via Yahoo Finance (yfinance)
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
                {!portfolio || portfolio.holdings.length === 0 ? (
                  <div className="text-center py-8 text-sm text-muted-foreground">
                    No active equity holdings yet. Use the Agentic Trade Advisor above to evaluate and buy a stock.
                  </div>
                ) : (
                  <>
                    {/* Mobile / Android Card List */}
                    <div className="space-y-3 md:hidden">
                      {portfolio.holdings.map((h) => (
                        <div key={h.ticker} className="rounded-lg border p-3.5 space-y-2.5 bg-card">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-sm">{h.ticker}</div>
                              <div className="text-xs text-muted-foreground truncate">
                                {h.company_name}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-semibold text-sm">
                                {formatMoney(h.current_value, currency)}
                              </div>
                              <div
                                className={`text-xs flex items-center justify-end gap-0.5 ${
                                  h.day_change_pct >= 0 ? "text-emerald-600" : "text-destructive"
                                }`}
                              >
                                {h.day_change_pct >= 0 ? (
                                  <ArrowUpRight className="h-3 w-3" />
                                ) : (
                                  <ArrowDownRight className="h-3 w-3" />
                                )}
                                {h.day_change_pct >= 0 ? "+" : ""}
                                {h.day_change_pct}% (1D)
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-xs border-t pt-2">
                            <div>
                              <div className="text-muted-foreground">Shares</div>
                              <div className="font-medium">{h.shares.toFixed(4)}</div>
                            </div>
                            <div>
                              <div className="text-muted-foreground">Avg Buy</div>
                              <div className="font-medium">{formatMoney(h.avg_buy_price, currency)}</div>
                            </div>
                            <div>
                              <div className="text-muted-foreground">Live Price</div>
                              <div className="font-medium">{formatMoney(h.current_price, currency)}</div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 border-t pt-2">
                            <span
                              className={`text-xs font-medium flex items-center gap-1 ${
                                h.unrealized_pnl >= 0 ? "text-emerald-600" : "text-destructive"
                              }`}
                            >
                              {h.unrealized_pnl >= 0 ? (
                                <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                              ) : (
                                <TrendingDown className="h-3.5 w-3.5 shrink-0" />
                              )}
                              {h.unrealized_pnl >= 0 ? "+" : ""}
                              {formatMoney(h.unrealized_pnl, currency)} ({h.unrealized_pnl_pct >= 0 ? "+" : ""}
                              {h.unrealized_pnl_pct.toFixed(2)}%)
                            </span>

                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs shrink-0"
                              onClick={() => {
                                const q = `Check news on ${h.ticker} and suggest whether to buy more or sell`;
                                setAgentQuery(q);
                                handleProposeTrade(q);
                              }}
                            >
                              Review / Trade
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-sm text-left border-collapse">
                        <thead>
                          <tr className="border-b text-xs text-muted-foreground">
                            <th className="py-2.5 px-3">Ticker</th>
                            <th className="py-2.5 px-3">Shares</th>
                            <th className="py-2.5 px-3">Avg Buy</th>
                            <th className="py-2.5 px-3">Live Price</th>
                            <th className="py-2.5 px-3">Market Value</th>
                            <th className="py-2.5 px-3">Unrealized P&amp;L</th>
                            <th className="py-2.5 px-3 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {portfolio.holdings.map((h) => (
                            <tr key={h.ticker} className="hover:bg-muted/30">
                              <td className="py-3 px-3">
                                <div className="font-semibold">{h.ticker}</div>
                                <div className="text-xs text-muted-foreground">{h.company_name}</div>
                              </td>
                              <td className="py-3 px-3">{h.shares.toFixed(4)}</td>
                              <td className="py-3 px-3">{formatMoney(h.avg_buy_price, currency)}</td>
                              <td className="py-3 px-3">
                                <div>{formatMoney(h.current_price, currency)}</div>
                                <div
                                  className={`text-xs flex items-center gap-0.5 ${
                                    h.day_change_pct >= 0 ? "text-emerald-600" : "text-destructive"
                                  }`}
                                >
                                  {h.day_change_pct >= 0 ? (
                                    <ArrowUpRight className="h-3 w-3" />
                                  ) : (
                                    <ArrowDownRight className="h-3 w-3" />
                                  )}
                                  {h.day_change_pct >= 0 ? "+" : ""}
                                  {h.day_change_pct}%
                                </div>
                              </td>
                              <td className="py-3 px-3 font-medium">
                                {formatMoney(h.current_value, currency)}
                              </td>
                              <td className="py-3 px-3">
                                <span
                                  className={`font-medium flex items-center gap-1 ${
                                    h.unrealized_pnl >= 0 ? "text-emerald-600" : "text-destructive"
                                  }`}
                                >
                                  {h.unrealized_pnl >= 0 ? (
                                    <TrendingUp className="h-3.5 w-3.5" />
                                  ) : (
                                    <TrendingDown className="h-3.5 w-3.5" />
                                  )}
                                  {h.unrealized_pnl >= 0 ? "+" : ""}
                                  {formatMoney(h.unrealized_pnl, currency)} (
                                  {h.unrealized_pnl_pct >= 0 ? "+" : ""}
                                  {h.unrealized_pnl_pct.toFixed(2)}%)
                                </span>
                              </td>
                              <td className="py-3 px-3 text-right">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs"
                                  onClick={() => {
                                    const q = `Check news on ${h.ticker} and suggest whether to buy more or sell`;
                                    setAgentQuery(q);
                                    handleProposeTrade(q);
                                  }}
                                >
                                  Review / Trade
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* HITL Transaction History */}
            <Card>
              <CardHeader className="p-4 sm:p-6 pb-3">
                <CardTitle className="text-base">HITL Decision &amp; Trade History</CardTitle>
                <CardDescription className="text-xs sm:text-sm">
                  Audit log of approved, modified, and rejected agent proposals
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
                {!portfolio || portfolio.transactions.length === 0 ? (
                  <div className="text-center py-6 text-sm text-muted-foreground">
                    No trades or HITL decisions recorded yet.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {portfolio.transactions.slice(0, 15).map((tx) => (
                      <div
                        key={tx.id}
                        className="rounded-lg border p-3 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                            <Badge variant={tx.status === "executed" ? "default" : "secondary"}>
                              {tx.status.toUpperCase()}
                            </Badge>
                            <span className="font-semibold">
                              {tx.action} {tx.ticker}
                            </span>
                            <span className="text-muted-foreground">({tx.sentiment} news)</span>
                          </div>
                          <div className="text-muted-foreground break-words">{tx.reason}</div>
                        </div>
                        <div className="text-left sm:text-right shrink-0">
                          <div className="font-semibold">
                            {tx.status === "executed"
                              ? `${formatMoney(tx.approved_amount, currency)} (${tx.shares.toFixed(
                                  4
                                )} sh @ ${formatMoney(tx.price_in_portfolio_currency, currency)})`
                              : `Suggested ${formatMoney(tx.suggested_amount, currency)} — Declined`}
                          </div>
                          <div className="text-muted-foreground">
                            {new Date(tx.timestamp).toLocaleString()}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </motion.div>
        </div>
      </div>
    </div>
  );
};

export default Portfolio;
