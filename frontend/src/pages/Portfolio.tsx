import { useState, useEffect, useCallback } from "react";
import { ChatHeader } from "@/components/ChatHeader";
import { ChatSidebar } from "@/components/ChatSidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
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
} from "lucide-react";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";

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

const Portfolio = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [portfolio, setPortfolio] = useState<PortfolioSnapshot | null>(null);
  const [loadingPortfolio, setLoadingPortfolio] = useState(true);

  // Capital setup form
  const [capitalInput, setCapitalInput] = useState("100000");
  const [currencyInput, setCurrencyInput] = useState("INR");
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

  const fetchPortfolio = useCallback(async () => {
    setLoadingPortfolio(true);
    try {
      const res = await fetch(`${API_BASE}/portfolio`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as PortfolioSnapshot;
      setPortfolio(data);
      setCapitalInput(String(data.initial_capital));
      setCurrencyInput(data.currency || "INR");
    } catch (error: unknown) {
      toast({
        title: "Failed to load portfolio",
        description: error instanceof Error ? error.message : "Could not reach backend.",
        variant: "destructive",
      });
    } finally {
      setLoadingPortfolio(false);
    }
  }, [toast]);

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
      const res = await fetch(`${API_BASE}/portfolio/capital`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          total_capital: parsed,
          currency: currencyInput,
          reset_holdings: resetHoldings,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as PortfolioSnapshot;
      setPortfolio(data);
      setResetHoldings(false);
      toast({
        title: "Capital Updated",
        description: `Portfolio capital set to ${formatMoney(data.initial_capital, data.currency)}.`,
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
      const res = await fetch(`${API_BASE}/portfolio/agent/propose`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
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
      const res = await fetch(`${API_BASE}/portfolio/agent/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          thread_id: pendingProposal.thread_id,
          decision,
          amount: amountToSend,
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
        setPortfolio(data.portfolio as PortfolioSnapshot);
      } else {
        await fetchPortfolio();
      }

      const tx = data.transaction as Transaction | undefined;
      if (decision === "approve" && tx) {
        toast({
          title: `${tx.action} Executed`,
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
    pendingProposal && pendingProposal.price_in_portfolio_currency > 0 && Number.isFinite(parsedOverride) && parsedOverride > 0
      ? parsedOverride / pendingProposal.price_in_portfolio_currency
      : 0;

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

        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-6xl mx-auto space-y-6 pb-8">
            {/* Page Header */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight flex items-center gap-2">
                  <Wallet className="h-6 w-6 text-cobalt" />
                  AI Portfolio Manager (LangGraph HITL)
                </h2>
                <p className="text-sm text-muted-foreground mt-1">
                  Live equity pricing via Yahoo Finance + 5-day Zerodha Pulse sentiment analysis with Human-in-the-Loop trade approval.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={fetchPortfolio}
                disabled={loadingPortfolio}
                className="gap-2"
              >
                <RefreshCw className={`h-4 w-4 ${loadingPortfolio ? "animate-spin" : ""}`} />
                Refresh Live Prices
              </Button>
            </div>

            {/* Summary KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Total Portfolio Value</CardDescription>
                  <CardTitle className="text-2xl">
                    {portfolio ? formatMoney(portfolio.total_portfolio_value, currency) : "—"}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  Budget Base: {portfolio ? formatMoney(portfolio.initial_capital, currency) : "—"}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Available Cash Capital</CardDescription>
                  <CardTitle className="text-2xl text-cobalt">
                    {portfolio ? formatMoney(portfolio.cash_balance, currency) : "—"}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  Ready for new equity deployments
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Invested Market Value</CardDescription>
                  <CardTitle className="text-2xl">
                    {portfolio ? formatMoney(portfolio.holdings_market_value, currency) : "—"}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  Cost Basis: {portfolio ? formatMoney(portfolio.invested_value, currency) : "—"}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Unrealized P&amp;L</CardDescription>
                  <CardTitle
                    className={`text-2xl flex items-center gap-1.5 ${
                      (portfolio?.unrealized_pnl || 0) >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                    }`}
                  >
                    {portfolio ? (
                      <>
                        {(portfolio.unrealized_pnl >= 0 ? "+" : "") +
                          formatMoney(portfolio.unrealized_pnl, currency)}
                      </>
                    ) : (
                      "—"
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  {portfolio ? `${portfolio.unrealized_pnl_pct >= 0 ? "+" : ""}${portfolio.unrealized_pnl_pct.toFixed(2)}% return` : "—"}
                </CardContent>
              </Card>
            </div>

            {/* Capital Configuration + Agentic Trade Request */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Total Capital Setup */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Capital Configuration</CardTitle>
                  <CardDescription>Set your total capital (XYZ) and base currency</CardDescription>
                </CardHeader>
                <CardContent>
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
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="currencySelect">Portfolio Currency</Label>
                      <select
                        id="currencySelect"
                        value={currencyInput}
                        onChange={(e) => setCurrencyInput(e.target.value)}
                        className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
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
                        className="rounded border-input"
                      />
                      Reset existing holdings &amp; transaction history
                    </label>
                    <Button type="submit" className="w-full" disabled={updatingCapital}>
                      {updatingCapital ? "Saving..." : "Update Capital"}
                    </Button>
                  </form>
                </CardContent>
              </Card>

              {/* LangGraph Agentic AI Trade Advisor */}
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-cobalt" />
                    Agentic Trade Advisor (HITL)
                  </CardTitle>
                  <CardDescription>
                    Ask to buy, sell, or review a stock. The agent fetches live yfinance prices, checks Zerodha Pulse news sentiment, and asks for your approval (with editable X/Y amount).
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleProposeTrade();
                    }}
                    className="flex gap-2"
                  >
                    <Input
                      value={agentQuery}
                      onChange={(e) => setAgentQuery(e.target.value)}
                      placeholder="e.g., Buy RELIANCE, Invest in NVDA, or Check negative news on TCS..."
                      disabled={proposing}
                    />
                    <Button type="submit" disabled={proposing || !agentQuery.trim()} className="shrink-0">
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
                        className="text-xs h-7"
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
                    <div className="rounded-lg border bg-muted/40 p-3 text-sm text-foreground">
                      {agentNotice}
                    </div>
                  )}

                  {/* HITL Approval Gate Card */}
                  {pendingProposal && (
                    <div className="rounded-xl border-2 border-cobalt/40 bg-card p-4 space-y-4 shadow-sm">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge
                              variant={pendingProposal.action === "BUY" ? "default" : "destructive"}
                              className={pendingProposal.action === "BUY" ? "bg-emerald-600 hover:bg-emerald-700" : ""}
                            >
                              PROPOSED {pendingProposal.action}
                            </Badge>
                            <Badge variant="outline" className="capitalize">
                              Sentiment: {pendingProposal.sentiment}
                            </Badge>
                            <span className="font-bold text-base">
                              {pendingProposal.ticker} — {pendingProposal.company_name}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            Live Price: {formatMoney(pendingProposal.native_price, pendingProposal.native_currency)}
                            {pendingProposal.native_currency !== pendingProposal.portfolio_currency && (
                              <> ({formatMoney(pendingProposal.price_in_portfolio_currency, pendingProposal.portfolio_currency)})</>
                            )}
                            {" · "}
                            1D:{" "}
                            <span className={pendingProposal.day_change_pct >= 0 ? "text-emerald-600" : "text-destructive"}>
                              {pendingProposal.day_change_pct >= 0 ? "+" : ""}
                              {pendingProposal.day_change_pct}%
                            </span>
                            {" · "}
                            5D: {pendingProposal.five_day_change_pct >= 0 ? "+" : ""}
                            {pendingProposal.five_day_change_pct}%
                          </p>
                        </div>

                        <div className="text-right text-xs text-muted-foreground">
                          <div>Available Cash: {formatMoney(pendingProposal.available_cash, pendingProposal.portfolio_currency)}</div>
                          <div>
                            Existing Holding: {formatMoney(pendingProposal.existing_holding_value, pendingProposal.portfolio_currency)} (
                            {pendingProposal.existing_shares.toFixed(4)} sh)
                          </div>
                        </div>
                      </div>

                      <div className="rounded-lg bg-muted/50 p-3 text-sm leading-relaxed">
                        <span className="font-semibold">Agent Thesis: </span>
                        {pendingProposal.rationale}
                      </div>

                      {pendingProposal.news_highlights?.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                            Retrieved Zerodha Pulse Context
                          </div>
                          <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                            {pendingProposal.news_highlights.slice(0, 4).map((item, idx) => (
                              <div key={idx} className="text-xs flex items-center justify-between gap-2 rounded border px-2.5 py-1.5 bg-background">
                                <span className="truncate">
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
                                      className="h-6 px-2 text-[11px]"
                                      onClick={() =>
                                        setOverrideAmount(String(Math.round(pendingProposal.available_cash * pct * 100) / 100))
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
                                      className="h-6 px-2 text-[11px]"
                                      onClick={() =>
                                        setOverrideAmount(
                                          String(Math.round(pendingProposal.existing_holding_value * pct * 100) / 100)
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

                          <div className="text-xs text-muted-foreground space-y-1 pb-2">
                            <div>
                              Agent Suggested:{" "}
                              <span className="font-semibold text-foreground">
                                {formatMoney(pendingProposal.suggested_amount, pendingProposal.portfolio_currency)}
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

                        <div className="flex flex-wrap gap-2 justify-end">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => handleDecision("reject")}
                            disabled={approving}
                            className="gap-1.5 text-destructive hover:text-destructive"
                          >
                            <XCircle className="h-4 w-4" />
                            Reject Trade
                          </Button>
                          <Button
                            type="button"
                            onClick={() => handleDecision("approve")}
                            disabled={approving}
                            className="gap-1.5 bg-cobalt hover:bg-cobalt-light text-white"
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
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Holdings Table */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Current Holdings</CardTitle>
                <CardDescription>Live valuation via Yahoo Finance (yfinance)</CardDescription>
              </CardHeader>
              <CardContent>
                {!portfolio || portfolio.holdings.length === 0 ? (
                  <div className="text-center py-8 text-sm text-muted-foreground">
                    No active equity holdings yet. Use the Agentic Trade Advisor above to evaluate and buy a stock.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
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
                              <div className={`text-xs flex items-center gap-0.5 ${h.day_change_pct >= 0 ? "text-emerald-600" : "text-destructive"}`}>
                                {h.day_change_pct >= 0 ? (
                                  <ArrowUpRight className="h-3 w-3" />
                                ) : (
                                  <ArrowDownRight className="h-3 w-3" />
                                )}
                                {h.day_change_pct >= 0 ? "+" : ""}
                                {h.day_change_pct}%
                              </div>
                            </td>
                            <td className="py-3 px-3 font-medium">{formatMoney(h.current_value, currency)}</td>
                            <td className="py-3 px-3">
                              <span className={`font-medium flex items-center gap-1 ${h.unrealized_pnl >= 0 ? "text-emerald-600" : "text-destructive"}`}>
                                {h.unrealized_pnl >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                                {h.unrealized_pnl >= 0 ? "+" : ""}
                                {formatMoney(h.unrealized_pnl, currency)} ({h.unrealized_pnl_pct >= 0 ? "+" : ""}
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
                )}
              </CardContent>
            </Card>

            {/* HITL Transaction History */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">HITL Decision &amp; Trade History</CardTitle>
                <CardDescription>Audit log of approved, modified, and rejected agent proposals</CardDescription>
              </CardHeader>
              <CardContent>
                {!portfolio || portfolio.transactions.length === 0 ? (
                  <div className="text-center py-6 text-sm text-muted-foreground">
                    No trades or HITL decisions recorded yet.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {portfolio.transactions.slice(0, 15).map((tx) => (
                      <div key={tx.id} className="rounded-lg border p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <Badge variant={tx.status === "executed" ? "default" : "secondary"}>
                              {tx.status.toUpperCase()}
                            </Badge>
                            <span className="font-semibold">
                              {tx.action} {tx.ticker}
                            </span>
                            <span className="text-muted-foreground">({tx.sentiment} news)</span>
                          </div>
                          <div className="text-muted-foreground">{tx.reason}</div>
                        </div>
                        <div className="text-right">
                          <div className="font-semibold">
                            {tx.status === "executed"
                              ? `${formatMoney(tx.approved_amount, currency)} (${tx.shares.toFixed(4)} sh @ ${formatMoney(tx.price_in_portfolio_currency, currency)})`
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
          </div>
        </div>
      </div>
    </div>
  );
};

export default Portfolio;
