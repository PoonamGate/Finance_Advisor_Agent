import json
import os
import threading
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import yfinance as yf

def _resolve_portfolio_file() -> str:
    custom = os.getenv("PORTFOLIO_DATA_PATH")
    if custom:
        return custom
    local_path = os.path.join(os.path.dirname(__file__), "portfolio_data.json")
    try:
        # Check if directory is writable (read-only on Vercel serverless)
        if os.access(os.path.dirname(local_path), os.W_OK):
            return local_path
    except Exception:
        pass
    tmp_dir = os.environ.get("TMPDIR", "/tmp") if os.name != "nt" else os.environ.get("TEMP", ".")
    return os.path.join(tmp_dir, "portfolio_data.json")


PORTFOLIO_FILE = _resolve_portfolio_file()
_file_lock = threading.Lock()

DEFAULT_PORTFOLIO: Dict[str, Any] = {
    "currency": "INR",
    "initial_capital": 100000.0,
    "cash_balance": 100000.0,
    "holdings": {},
    "transactions": [],
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def normalize_portfolio_data(data: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Sanitize a client-supplied or disk-loaded portfolio dict into canonical storage shape."""
    if not isinstance(data, dict):
        return json.loads(json.dumps(DEFAULT_PORTFOLIO))

    raw_holdings = data.get("holdings")
    clean_holdings: Dict[str, Dict[str, Any]] = {}
    if isinstance(raw_holdings, dict):
        for ticker, h in raw_holdings.items():
            if not isinstance(h, dict):
                continue
            sym = str(h.get("ticker") or ticker).strip().upper()
            shares = float(h.get("shares", 0.0) or 0.0)
            if not sym or shares <= 0:
                continue
            avg_buy = float(h.get("avg_buy_price", 0.0) or 0.0)
            invested = float(h.get("invested_amount", shares * avg_buy) or 0.0)
            clean_holdings[sym] = {
                "ticker": sym,
                "company_name": str(h.get("company_name") or sym),
                "shares": round(shares, 6),
                "avg_buy_price": round(avg_buy, 4),
                "native_currency": str(h.get("native_currency") or "INR").upper(),
                "invested_amount": round(invested, 2),
                "updated_at": h.get("updated_at") or _now_iso(),
            }
    elif isinstance(raw_holdings, list):
        # Also allow snapshot-style holdings list from frontend localStorage
        for h in raw_holdings:
            if not isinstance(h, dict):
                continue
            sym = str(h.get("ticker") or "").strip().upper()
            shares = float(h.get("shares", 0.0) or 0.0)
            if not sym or shares <= 0:
                continue
            avg_buy = float(h.get("avg_buy_price", 0.0) or 0.0)
            invested = float(h.get("invested_amount", shares * avg_buy) or 0.0)
            clean_holdings[sym] = {
                "ticker": sym,
                "company_name": str(h.get("company_name") or sym),
                "shares": round(shares, 6),
                "avg_buy_price": round(avg_buy, 4),
                "native_currency": str(h.get("native_currency") or "INR").upper(),
                "invested_amount": round(invested, 2),
                "updated_at": h.get("updated_at") or _now_iso(),
            }

    raw_txs = data.get("transactions")
    clean_txs = list(raw_txs[:100]) if isinstance(raw_txs, list) else []

    return {
        "currency": str(data.get("currency") or "INR").upper(),
        "initial_capital": round(float(data.get("initial_capital", 100000.0) or 0.0), 2),
        "cash_balance": round(float(data.get("cash_balance", 100000.0) or 0.0), 2),
        "holdings": clean_holdings,
        "transactions": clean_txs,
    }


def load_portfolio(portfolio_data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    if portfolio_data is not None:
        return normalize_portfolio_data(portfolio_data)
    with _file_lock:
        if not os.path.exists(PORTFOLIO_FILE):
            save_portfolio_unlocked(DEFAULT_PORTFOLIO)
            return json.loads(json.dumps(DEFAULT_PORTFOLIO))
        try:
            with open(PORTFOLIO_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
            return normalize_portfolio_data(data)
        except Exception:
            return json.loads(json.dumps(DEFAULT_PORTFOLIO))


def save_portfolio_unlocked(data: Dict[str, Any]) -> None:
    tmp_path = f"{PORTFOLIO_FILE}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
    os.replace(tmp_path, PORTFOLIO_FILE)


def save_portfolio(data: Dict[str, Any]) -> None:
    with _file_lock:
        save_portfolio_unlocked(data)


def set_portfolio_capital(
    total_capital: float,
    currency: Optional[str] = None,
    reset_holdings: bool = False,
    portfolio_data: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Update user's total capital / available cash."""
    if total_capital < 0:
        raise ValueError("Capital cannot be negative.")

    with _file_lock:
        data = normalize_portfolio_data(portfolio_data) if portfolio_data is not None else _load_unlocked()
        if currency:
            data["currency"] = currency.upper()

        if reset_holdings:
            data["holdings"] = {}
            data["transactions"] = []
            data["initial_capital"] = round(float(total_capital), 2)
            data["cash_balance"] = round(float(total_capital), 2)
        else:
            invested_sum = sum(
                float(h.get("invested_amount", 0.0)) for h in data["holdings"].values()
            )
            # Adjust cash relative to new total capital budget if possible
            if total_capital >= invested_sum:
                data["initial_capital"] = round(float(total_capital), 2)
                data["cash_balance"] = round(float(total_capital) - invested_sum, 2)
            else:
                # Treat input directly as available cash addition/override if below invested sum
                data["initial_capital"] = round(float(total_capital) + invested_sum, 2)
                data["cash_balance"] = round(float(total_capital), 2)

        save_portfolio_unlocked(data)
        return data


def _load_unlocked() -> Dict[str, Any]:
    if not os.path.exists(PORTFOLIO_FILE):
        return json.loads(json.dumps(DEFAULT_PORTFOLIO))
    try:
        with open(PORTFOLIO_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        return {
            "currency": data.get("currency", "INR"),
            "initial_capital": float(data.get("initial_capital", 100000.0)),
            "cash_balance": float(data.get("cash_balance", 100000.0)),
            "holdings": data.get("holdings", {}),
            "transactions": data.get("transactions", []),
        }
    except Exception:
        return json.loads(json.dumps(DEFAULT_PORTFOLIO))


def get_fx_rate(from_currency: str, to_currency: str) -> float:
    """Fetch live FX conversion rate via yfinance (e.g., USD -> INR)."""
    src = (from_currency or "USD").upper()
    dst = (to_currency or "INR").upper()
    if src == dst:
        return 1.0

    pair = f"{src}{dst}=X"
    try:
        hist = yf.Ticker(pair).history(period="5d")
        if not hist.empty:
            return float(hist["Close"].dropna().iloc[-1])
    except Exception:
        pass

    inv_pair = f"{dst}{src}=X"
    try:
        hist = yf.Ticker(inv_pair).history(period="5d")
        if not hist.empty:
            val = float(hist["Close"].dropna().iloc[-1])
            if val > 0:
                return 1.0 / val
    except Exception:
        pass

    # Fallback approximate rate if FX endpoint temporarily unavailable
    if src == "USD" and dst == "INR":
        return 84.5
    if src == "INR" and dst == "USD":
        return 1.0 / 84.5
    return 1.0


def fetch_stock_quote(
    symbol_candidates: List[str],
    portfolio_currency: str = "INR",
    fallback_query: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """
    Resolve a ticker via yfinance and return live quote + 5-day return + currency conversion.
    """
    candidates: List[str] = []
    for sym in symbol_candidates:
        s = (sym or "").strip().upper()
        if not s:
            continue
        if s not in candidates:
            candidates.append(s)
        if "." not in s and f"{s}.NS" not in candidates:
            candidates.append(f"{s}.NS")

    # Try yfinance Search if provided a company name or bare symbol didn't match
    if fallback_query:
        try:
            search = yf.Search(fallback_query, max_results=5)
            for q in getattr(search, "quotes", []) or []:
                sym = (q.get("symbol") or "").strip().upper()
                if sym and sym not in candidates:
                    candidates.append(sym)
        except Exception:
            pass

    for sym in candidates:
        try:
            ticker_obj = yf.Ticker(sym)
            hist = ticker_obj.history(period="5d")
            if hist is None or hist.empty:
                continue

            closes = hist["Close"].dropna()
            if closes.empty:
                continue

            current_price = float(closes.iloc[-1])
            prev_close = float(closes.iloc[-2]) if len(closes) >= 2 else current_price
            first_close = float(closes.iloc[0])

            fast_info = getattr(ticker_obj, "fast_info", None)
            native_currency = "INR" if sym.endswith((".NS", ".BO")) else "USD"
            company_name = sym

            try:
                if fast_info is not None:
                    cur = fast_info.get("currency") if isinstance(fast_info, dict) else getattr(fast_info, "currency", None)
                    if cur:
                        native_currency = str(cur).upper()
            except Exception:
                pass

            try:
                info = ticker_obj.info or {}
                company_name = info.get("shortName") or info.get("longName") or sym
                if info.get("currency"):
                    native_currency = str(info["currency"]).upper()
            except Exception:
                pass

            fx_rate = get_fx_rate(native_currency, portfolio_currency)
            price_in_portfolio_currency = current_price * fx_rate
            day_change = current_price - prev_close
            day_change_pct = (day_change / prev_close * 100.0) if prev_close else 0.0
            five_day_change_pct = ((current_price - first_close) / first_close * 100.0) if first_close else 0.0

            return {
                "ticker": sym,
                "company_name": company_name,
                "native_price": round(current_price, 4),
                "native_currency": native_currency,
                "portfolio_currency": portfolio_currency.upper(),
                "fx_rate": round(fx_rate, 4),
                "price_in_portfolio_currency": round(price_in_portfolio_currency, 4),
                "prev_close": round(prev_close, 4),
                "day_change": round(day_change, 4),
                "day_change_pct": round(day_change_pct, 2),
                "five_day_change_pct": round(five_day_change_pct, 2),
                "fetched_at": _now_iso(),
            }
        except Exception:
            continue

    return None


def execute_portfolio_trade(
    action: str,
    ticker: str,
    company_name: str,
    amount: float,
    price_in_portfolio_currency: float,
    native_price: float,
    native_currency: str,
    suggested_amount: float,
    sentiment: str,
    reason: str,
    decision: str = "approve",
    portfolio_data: Optional[Dict[str, Any]] = None,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """
    Apply an approved BUY/SELL trade or log a rejected trade to portfolio_data.json.
    Returns (transaction_record, updated_portfolio_data).
    """
    act = action.upper()
    if act not in ("BUY", "SELL"):
        raise ValueError(f"Unsupported trade action: {action}")

    with _file_lock:
        data = normalize_portfolio_data(portfolio_data) if portfolio_data is not None else _load_unlocked()
        holdings = data["holdings"]
        cash = float(data["cash_balance"])
        tx_id = str(uuid.uuid4())[:8]

        if decision == "reject":
            tx = {
                "id": tx_id,
                "timestamp": _now_iso(),
                "action": act,
                "status": "rejected",
                "ticker": ticker,
                "company_name": company_name,
                "suggested_amount": round(float(suggested_amount), 2),
                "approved_amount": 0.0,
                "price_in_portfolio_currency": round(float(price_in_portfolio_currency), 4),
                "native_price": round(float(native_price), 4),
                "native_currency": native_currency,
                "shares": 0.0,
                "sentiment": sentiment,
                "reason": reason,
            }
            data["transactions"].insert(0, tx)
            data["transactions"] = data["transactions"][:100]
            save_portfolio_unlocked(data)
            return tx, data

        if amount <= 0:
            raise ValueError("Trade amount must be greater than 0.")
        if price_in_portfolio_currency <= 0:
            raise ValueError("Invalid live market price.")

        if act == "BUY":
            if amount > cash + 1e-6:
                raise ValueError(
                    f"Insufficient cash balance ({cash:.2f}) for BUY amount ({amount:.2f})."
                )
            buy_amount = min(float(amount), cash)
            shares_bought = buy_amount / price_in_portfolio_currency

            existing = holdings.get(ticker)
            if existing:
                old_shares = float(existing["shares"])
                old_invested = float(existing["invested_amount"])
                new_shares = old_shares + shares_bought
                new_invested = old_invested + buy_amount
                avg_price = new_invested / new_shares if new_shares > 0 else price_in_portfolio_currency
                holdings[ticker] = {
                    "ticker": ticker,
                    "company_name": company_name,
                    "shares": round(new_shares, 6),
                    "avg_buy_price": round(avg_price, 4),
                    "native_currency": native_currency,
                    "invested_amount": round(new_invested, 2),
                    "updated_at": _now_iso(),
                }
            else:
                holdings[ticker] = {
                    "ticker": ticker,
                    "company_name": company_name,
                    "shares": round(shares_bought, 6),
                    "avg_buy_price": round(price_in_portfolio_currency, 4),
                    "native_currency": native_currency,
                    "invested_amount": round(buy_amount, 2),
                    "updated_at": _now_iso(),
                }

            data["cash_balance"] = round(max(0.0, cash - buy_amount), 2)
            shares_delta = shares_bought
            executed_amount = buy_amount

        else:  # SELL
            existing = holdings.get(ticker)
            if not existing or float(existing.get("shares", 0.0)) <= 0:
                raise ValueError(f"No existing holding found for {ticker} to sell.")

            existing_shares = float(existing["shares"])
            max_sell_value = existing_shares * price_in_portfolio_currency
            if amount > max_sell_value * 1.02:
                raise ValueError(
                    f"Sell amount ({amount:.2f}) exceeds current holding value ({max_sell_value:.2f})."
                )

            sell_amount = min(float(amount), max_sell_value)
            shares_sold = min(existing_shares, sell_amount / price_in_portfolio_currency)
            remaining_shares = max(0.0, existing_shares - shares_sold)

            if remaining_shares <= 1e-6:
                holdings.pop(ticker, None)
            else:
                ratio_kept = remaining_shares / existing_shares
                existing["shares"] = round(remaining_shares, 6)
                existing["invested_amount"] = round(float(existing["invested_amount"]) * ratio_kept, 2)
                existing["updated_at"] = _now_iso()

            data["cash_balance"] = round(cash + sell_amount, 2)
            shares_delta = shares_sold
            executed_amount = sell_amount

        tx = {
            "id": tx_id,
            "timestamp": _now_iso(),
            "action": act,
            "status": "executed",
            "ticker": ticker,
            "company_name": company_name,
            "suggested_amount": round(float(suggested_amount), 2),
            "approved_amount": round(float(executed_amount), 2),
            "price_in_portfolio_currency": round(float(price_in_portfolio_currency), 4),
            "native_price": round(float(native_price), 4),
            "native_currency": native_currency,
            "shares": round(float(shares_delta), 6),
            "sentiment": sentiment,
            "reason": reason,
        }
        data["transactions"].insert(0, tx)
        data["transactions"] = data["transactions"][:100]
        save_portfolio_unlocked(data)
        return tx, data


def get_portfolio_snapshot(portfolio_data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Return portfolio with live yfinance valuations for all current holdings."""
    data = load_portfolio(portfolio_data)
    portfolio_currency = data.get("currency", "INR")
    cash_balance = float(data.get("cash_balance", 0.0))
    initial_capital = float(data.get("initial_capital", 0.0))

    enriched_holdings: List[Dict[str, Any]] = []
    holdings_market_value = 0.0
    total_cost_basis = 0.0

    for ticker, holding in data.get("holdings", {}).items():
        shares = float(holding.get("shares", 0.0))
        avg_buy_price = float(holding.get("avg_buy_price", 0.0))
        invested = float(holding.get("invested_amount", shares * avg_buy_price))
        quote = fetch_stock_quote([ticker], portfolio_currency=portfolio_currency)

        if quote:
            current_price = float(quote["price_in_portfolio_currency"])
            native_price = float(quote["native_price"])
            native_currency = quote["native_currency"]
            day_change_pct = quote["day_change_pct"]
        else:
            current_price = avg_buy_price
            native_price = avg_buy_price
            native_currency = holding.get("native_currency", portfolio_currency)
            day_change_pct = 0.0

        current_value = shares * current_price
        unrealized_pnl = current_value - invested
        unrealized_pnl_pct = (unrealized_pnl / invested * 100.0) if invested > 0 else 0.0

        holdings_market_value += current_value
        total_cost_basis += invested

        enriched_holdings.append(
            {
                "ticker": ticker,
                "company_name": holding.get("company_name", ticker),
                "shares": round(shares, 6),
                "avg_buy_price": round(avg_buy_price, 2),
                "current_price": round(current_price, 2),
                "native_price": round(native_price, 2),
                "native_currency": native_currency,
                "invested_amount": round(invested, 2),
                "current_value": round(current_value, 2),
                "unrealized_pnl": round(unrealized_pnl, 2),
                "unrealized_pnl_pct": round(unrealized_pnl_pct, 2),
                "day_change_pct": day_change_pct,
                "updated_at": holding.get("updated_at"),
            }
        )

    total_portfolio_value = cash_balance + holdings_market_value
    unrealized_total_pnl = holdings_market_value - total_cost_basis
    unrealized_total_pnl_pct = (
        (unrealized_total_pnl / total_cost_basis * 100.0) if total_cost_basis > 0 else 0.0
    )

    return {
        "currency": portfolio_currency,
        "initial_capital": round(initial_capital, 2),
        "cash_balance": round(cash_balance, 2),
        "invested_value": round(total_cost_basis, 2),
        "holdings_market_value": round(holdings_market_value, 2),
        "total_portfolio_value": round(total_portfolio_value, 2),
        "unrealized_pnl": round(unrealized_total_pnl, 2),
        "unrealized_pnl_pct": round(unrealized_total_pnl_pct, 2),
        "holdings": enriched_holdings,
        "transactions": data.get("transactions", []),
    }
