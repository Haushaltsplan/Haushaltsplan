#!/usr/bin/env python3
"""
Universal S&P 500 / Nasdaq 100 Fundamental & Market Data Fetcher for the
15-Minute High-End Stock Analysis Pipeline (GEMINI.md).

Sources:
  1. SEC EDGAR (10-K / 10-Q CompanyFacts & XBRL) via `edgartools`
  2. Data-Quality Validation & Cleaning via `scripts/sec_data_validator.py`
  3. 10-Year Total-Return Prices (vs. SPY), Estimates, Multiples & Ownership via `yfinance`

Every metric is hard-computed in Python so the LLM never computes or guesses numbers.

Usage:
    python scripts/longform/fetch_edgar_data.py MA --out out/longform/MA/fundamentals.json
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys
import warnings
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

import numpy as np
import pandas as pd
import yfinance as yf

from sec_data_validator import ValidateConfig, validate_sec_dataframe


# ---------------------------------------------------------------------------
# Environment & Helpers
# ---------------------------------------------------------------------------


def load_env_local(root: Path) -> None:
    env_path = root / ".env.local"
    if not env_path.exists():
        return
    for raw in env_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip()
        if len(v) >= 2 and ((v[0] == v[-1] == '"') or (v[0] == v[-1] == "'")):
            v = v[1:-1]
        if k and k not in os.environ:
            os.environ[k] = v


def clean_float(v: Any, ndigits: int | None = None) -> float | None:
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(f):
        return None
    return round(f, ndigits) if ndigits is not None else f


def sanitize_json(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {str(k): sanitize_json(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [sanitize_json(x) for x in obj]
    if isinstance(obj, (np.bool_, bool)):
        return bool(obj)
    if isinstance(obj, (np.floating, float)):
        f = float(obj)
        return None if not math.isfinite(f) else f
    if isinstance(obj, (np.integer, int)):
        return int(obj)
    if pd.isna(obj) if not isinstance(obj, (str, bytes)) else False:
        return None
    return obj


def fmt_usd(n: float | None) -> str:
    if n is None or not math.isfinite(n):
        return "N/A"
    sign = "-" if n < 0 else ""
    a = abs(n)
    if a >= 1e12:
        return f"{sign}${a / 1e12:.2f} trillion"
    if a >= 1e9:
        return f"{sign}${a / 1e9:.1f} billion"
    if a >= 1e6:
        return f"{sign}${a / 1e6:.0f} million"
    return f"{sign}${round(a):,}"


def fmt_pct(n: float | None, signed: bool = False) -> str:
    if n is None or not math.isfinite(n):
        return "N/A"
    s = "+" if (signed and n > 0) else ""
    if abs(n) >= 100:
        return f"{s}{round(n)}%"
    return f"{s}{n:.1f}%"


def fmt_mult(n: float | None) -> str:
    if n is None or not math.isfinite(n):
        return "N/A"
    return f"{n:.1f}x"


def compute_cagr(start: float | None, end: float | None, years: float) -> float | None:
    if start is None or end is None or years <= 0:
        return None
    if start <= 0 or end <= 0:
        return None
    val = (math.pow(end / start, 1.0 / years) - 1.0) * 100.0
    return clean_float(val, 2)


# ---------------------------------------------------------------------------
# 1. SEC EDGAR via edgartools
# ---------------------------------------------------------------------------

REVENUE_CONCEPTS = [
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "Revenues",
    "SalesRevenueNet",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "SalesRevenueServicesNet",
    "SalesRevenueGoodsNet",
]
EBIT_CONCEPTS = ["OperatingIncomeLoss"]
NI_CONCEPTS = ["NetIncomeLoss", "ProfitLoss"]
OCF_CONCEPTS = [
    "NetCashProvidedByUsedInOperatingActivities",
    "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations",
]
CAPEX_CONCEPTS = [
    "PaymentsToAcquirePropertyPlantAndEquipment",
    "PaymentsToAcquireProductiveAssets",
    "CapitalExpendituresIncurredButNotYetPaid",
    "PaymentsForCapitalImprovements",
]
DA_CONCEPTS = [
    "DepreciationDepletionAndAmortization",
    "DepreciationAndAmortization",
    "Depreciation",
]
DEBT_LONG_CONCEPTS = [
    "LongTermDebtNoncurrent",
    "LongTermDebt",
    "LongTermDebtAndCapitalLeaseObligations",
]
DEBT_SHORT_CONCEPTS = [
    "LongTermDebtCurrent",
    "ShortTermBorrowings",
    "DebtCurrent",
    "CommercialPaper",
]
CASH_CONCEPTS = [
    "CashAndCashEquivalentsAtCarryingValue",
    "CashCashEquivalentsAndShortTermInvestments",
    "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
]
SHORT_TERM_INV_CONCEPTS = [
    "ShortTermInvestments",
    "MarketableSecuritiesCurrent",
    "AvailableForSaleSecuritiesDebtSecuritiesCurrent",
]
INTEREST_CONCEPTS = [
    "InterestExpense",
    "InterestExpenseDebt",
    "InterestAndDebtExpense",
]
ASSETS_CONCEPTS = ["Assets"]
LIAB_CONCEPTS = ["Liabilities"]
EQUITY_CONCEPTS = [
    "StockholdersEquity",
    "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
]
SHARES_CONCEPTS = [
    "WeightedAverageNumberOfDilutedSharesOutstanding",
    "CommonStockSharesOutstanding",
    "EntityCommonStockSharesOutstanding",
]
SBC_CONCEPTS = ["ShareBasedCompensation", "AllocatedShareBasedCompensationExpense"]
BUYBACK_CONCEPTS = [
    "PaymentsForRepurchaseOfCommonStock",
    "PaymentsForRepurchaseOfEquity",
]
DIVIDENDS_PAID_CONCEPTS = [
    "PaymentsOfDividendsCommonStock",
    "PaymentsOfDividends",
]
TAX_EXPENSE_CONCEPTS = ["IncomeTaxExpenseBenefit"]
PRETAX_INCOME_CONCEPTS = [
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments",
]


def _extract_annual_series_from_companyfacts(
    facts_df: pd.DataFrame,
    concepts: list[str],
    is_instant: bool = False,
    unit_filter: str = "USD",
) -> dict[int, float]:
    """
    Extract one authoritative annual value per fiscal year from edgartools facts DataFrame.
    Prefers 10-K / 20-F annual durations (~330-400 days) or year-end instants, and picks
    the most recent filing when restated figures exist.
    """
    if facts_df is None or len(facts_df) == 0:
        return {}

    col_map = {c.lower(): c for c in facts_df.columns}
    concept_col = col_map.get("concept") or col_map.get("tag") or col_map.get("fact")
    val_col = col_map.get("numeric_value") or col_map.get("val") or col_map.get("value")
    form_col = col_map.get("form") or col_map.get("form_type")
    end_col = col_map.get("period_end") or col_map.get("end")
    start_col = col_map.get("period_start") or col_map.get("start")
    filed_col = col_map.get("filing_date") or col_map.get("filed")
    unit_col = col_map.get("unit") or col_map.get("units")
    fy_col = col_map.get("fiscal_year") or col_map.get("fy")
    fp_col = col_map.get("fiscal_period") or col_map.get("fp")

    if not concept_col or not val_col or not end_col:
        return {}

    # Normalize concept names (strip us-gaap: / dei: prefix)
    concept_series = facts_df[concept_col].astype(str).str.replace(r"^[a-zA-Z0-9_-]+:", "", regex=True)

    by_year: dict[int, tuple[int, str, float]] = {}  # year -> (priority_idx, filed_str, value)

    for prio, cname in enumerate(concepts):
        sub = facts_df.loc[concept_series == cname]
        if len(sub) == 0:
            continue
        if form_col:
            forms = sub[form_col].astype(str).str.upper()
            sub = sub.loc[forms.isin(["10-K", "10-K/A", "20-F", "20-F/A"])]
        if len(sub) == 0:
            continue
        if unit_col and unit_filter:
            units = sub[unit_col].astype(str).str.upper()
            if unit_filter == "SHARES":
                sub = sub.loc[units.str.contains("SHARE")]
            else:
                sub = sub.loc[units.str.startswith(unit_filter)]
        if len(sub) == 0:
            continue

        # Filter to annual duration when not instant
        end_dt = pd.to_datetime(sub[end_col], errors="coerce")
        if not is_instant and start_col:
            start_dt = pd.to_datetime(sub[start_col], errors="coerce")
            dur = (end_dt - start_dt).dt.days
            sub = sub.loc[dur.between(320, 405)]
            end_dt = pd.to_datetime(sub[end_col], errors="coerce")
        elif fp_col:
            fp = sub[fp_col].astype(str).str.upper()
            sub = sub.loc[fp.isin(["FY", "Q4", "NAN", "NONE", ""])]
            end_dt = pd.to_datetime(sub[end_col], errors="coerce")

        if len(sub) == 0:
            continue

        for idx, row in sub.iterrows():
            val = clean_float(row[val_col])
            if val is None:
                continue
            ed = end_dt.loc[idx]
            if pd.isna(ed):
                continue
            # Use period end year (for Jan fiscal ends like WMT/NVDA, subtract 1 month)
            yr = int((ed - pd.Timedelta(days=35)).year)
            if yr < 2010 or yr > datetime.now().year + 1:
                continue
            filed_str = str(row[filed_col]) if filed_col and pd.notna(row[filed_col]) else ""
            existing = by_year.get(yr)
            # Prefer higher priority concept; within same concept prefer latest filing
            if existing is None or prio < existing[0] or (prio == existing[0] and filed_str > existing[1]):
                by_year[yr] = (prio, filed_str, val)

    return {yr: rec[2] for yr, rec in sorted(by_year.items())}


def fetch_edgartools_data(ticker: str) -> tuple[pd.DataFrame, dict[str, Any]]:
    """
    Fetch 10-year annual financials + segment/geo hints from SEC EDGAR via edgartools.
    Returns (annual_df_in_raw_usd, meta_dict).
    """
    from edgar import Company, set_identity

    identity = (
        os.environ.get("EDGAR_USER_AGENT")
        or os.environ.get("SEC_EDGAR_USER_AGENT")
        or "OmniaStockAnalysis research@omnia-app.local"
    ).strip()
    set_identity(identity)

    company = Company(ticker)
    meta: dict[str, Any] = {
        "cik": str(getattr(company, "cik", "") or ""),
        "edgarName": str(getattr(company, "name", "") or ticker),
        "sicDescription": str(getattr(company, "sic_description", "") or ""),
        "segments": [],
        "geographies": [],
        "edgarNotes": [],
    }

    facts_obj = company.get_facts()
    facts_df: pd.DataFrame | None = None
    if facts_obj is not None:
        if hasattr(facts_obj, "to_pandas"):
            facts_df = facts_obj.to_pandas()
        elif isinstance(facts_obj, pd.DataFrame):
            facts_df = facts_obj

    if facts_df is None or len(facts_df) == 0:
        meta["edgarNotes"].append("edgartools returned empty CompanyFacts; falling back to yfinance financials.")
        return pd.DataFrame(), meta

    rev = _extract_annual_series_from_companyfacts(facts_df, REVENUE_CONCEPTS, is_instant=False)
    ebit = _extract_annual_series_from_companyfacts(facts_df, EBIT_CONCEPTS, is_instant=False)
    ni = _extract_annual_series_from_companyfacts(facts_df, NI_CONCEPTS, is_instant=False)
    ocf = _extract_annual_series_from_companyfacts(facts_df, OCF_CONCEPTS, is_instant=False)
    capex = _extract_annual_series_from_companyfacts(facts_df, CAPEX_CONCEPTS, is_instant=False)
    da = _extract_annual_series_from_companyfacts(facts_df, DA_CONCEPTS, is_instant=False)
    debt_l = _extract_annual_series_from_companyfacts(facts_df, DEBT_LONG_CONCEPTS, is_instant=True)
    debt_s = _extract_annual_series_from_companyfacts(facts_df, DEBT_SHORT_CONCEPTS, is_instant=True)
    cash = _extract_annual_series_from_companyfacts(facts_df, CASH_CONCEPTS, is_instant=True)
    st_inv = _extract_annual_series_from_companyfacts(facts_df, SHORT_TERM_INV_CONCEPTS, is_instant=True)
    interest = _extract_annual_series_from_companyfacts(facts_df, INTEREST_CONCEPTS, is_instant=False)
    assets = _extract_annual_series_from_companyfacts(facts_df, ASSETS_CONCEPTS, is_instant=True)
    liab = _extract_annual_series_from_companyfacts(facts_df, LIAB_CONCEPTS, is_instant=True)
    equity = _extract_annual_series_from_companyfacts(facts_df, EQUITY_CONCEPTS, is_instant=True)
    shares = _extract_annual_series_from_companyfacts(facts_df, SHARES_CONCEPTS, is_instant=False, unit_filter="SHARES")
    if not shares:
        shares = _extract_annual_series_from_companyfacts(facts_df, SHARES_CONCEPTS, is_instant=True, unit_filter="SHARES")
    sbc = _extract_annual_series_from_companyfacts(facts_df, SBC_CONCEPTS, is_instant=False)
    buybacks = _extract_annual_series_from_companyfacts(facts_df, BUYBACK_CONCEPTS, is_instant=False)
    dividends = _extract_annual_series_from_companyfacts(facts_df, DIVIDENDS_PAID_CONCEPTS, is_instant=False)
    tax = _extract_annual_series_from_companyfacts(facts_df, TAX_EXPENSE_CONCEPTS, is_instant=False)
    pretax = _extract_annual_series_from_companyfacts(facts_df, PRETAX_INCOME_CONCEPTS, is_instant=False)

    all_years = sorted(set(rev) | set(ebit) | set(ni) | set(ocf))
    # Keep last 12 years so 10-year CAGR + validation always has context
    all_years = all_years[-12:]
    rows = []
    for y in all_years:
        r_v = rev.get(y)
        e_v = ebit.get(y)
        ni_v = ni.get(y)
        ocf_v = ocf.get(y)
        cx_v = abs(capex[y]) if y in capex else None
        fcf_v = (ocf_v - cx_v) if (ocf_v is not None and cx_v is not None) else None
        da_v = abs(da[y]) if y in da else None
        ebitda_v = (e_v + da_v) if (e_v is not None and da_v is not None) else None
        td_v = None
        if y in debt_l or y in debt_s:
            td_v = (debt_l.get(y, 0.0) or 0.0) + (debt_s.get(y, 0.0) or 0.0)
        c_v = None
        if y in cash or y in st_inv:
            c_v = (cash.get(y, 0.0) or 0.0) + (st_inv.get(y, 0.0) or 0.0)
        rows.append(
            {
                "year": y,
                "revenue": r_v,
                "ebit": e_v,
                "net_income": ni_v,
                "ocf": ocf_v,
                "capex": cx_v,
                "fcf": fcf_v,
                "da": da_v,
                "ebitda": ebitda_v,
                "total_debt": td_v,
                "cash": c_v,
                "interest_expense": abs(interest[y]) if y in interest else None,
                "assets": assets.get(y),
                "liabilities": liab.get(y),
                "equity": equity.get(y),
                "shares": shares.get(y),
                "sbc": abs(sbc[y]) if y in sbc else None,
                "buybacks": abs(buybacks[y]) if y in buybacks else None,
                "dividends_paid": abs(dividends[y]) if y in dividends else None,
                "tax_expense": tax.get(y),
                "pretax_income": pretax.get(y),
            }
        )

    df = pd.DataFrame(rows)

    # Try extracting segment & geographic disaggregation from latest 10-K XBRL
    try:
        segs, geos = _extract_segments_and_geo_from_latest_10k(company, rev)
        meta["segments"] = segs
        meta["geographies"] = geos
    except Exception as exc:
        meta["edgarNotes"].append(f"Segment/Geo XBRL extraction skipped: {exc}")

    return df, meta


def _clean_member_label(raw: str) -> str:
    s = re.sub(r"^[a-zA-Z0-9_-]+:", "", str(raw or ""))
    s = re.sub(r"(Member|Segment|Domain|Axis|GeographicArea|Country)$", "", s)
    s = re.sub(r"([a-z])([A-Z])", r"\1 \2", s)
    s = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1 \2", s)
    return re.sub(r"\s+", " ", s).strip()


def _extract_segments_and_geo_from_latest_10k(
    company: Any, rev_by_year: dict[int, float]
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Best-effort XBRL dimensional revenue split (product segments & geographies) from latest 10-K."""
    filings = company.get_filings(form="10-K")
    if not filings or len(filings) == 0:
        return [], []
    latest = filings.latest()
    if latest is None or not hasattr(latest, "xbrl"):
        return [], []
    xb = latest.xbrl()
    if xb is None or not hasattr(xb, "facts"):
        return [], []
    fdf = xb.facts.to_pandas() if hasattr(xb.facts, "to_pandas") else None
    if fdf is None or len(fdf) == 0:
        return [], []

    cols = {c.lower(): c for c in fdf.columns}
    concept_col = cols.get("concept") or cols.get("tag")
    val_col = cols.get("numeric_value") or cols.get("value") or cols.get("val")
    dim_cols = [c for c in fdf.columns if "dim" in c.lower() or "axis" in c.lower() or "segment" in c.lower()]
    if not concept_col or not val_col or not dim_cols:
        return [], []

    c_norm = fdf[concept_col].astype(str).str.replace(r"^[a-zA-Z0-9_-]+:", "", regex=True)
    rev_rows = fdf.loc[c_norm.isin(REVENUE_CONCEPTS)].copy()
    if len(rev_rows) == 0:
        return [], []

    # Pick latest annual end date
    end_col = cols.get("period_end") or cols.get("end")
    start_col = cols.get("period_start") or cols.get("start")
    if end_col and start_col:
        ed = pd.to_datetime(rev_rows[end_col], errors="coerce")
        sd = pd.to_datetime(rev_rows[start_col], errors="coerce")
        rev_rows = rev_rows.loc[(ed - sd).dt.days.between(320, 405)]
        if len(rev_rows) == 0:
            return [], []
        max_end = pd.to_datetime(rev_rows[end_col], errors="coerce").max()
        rev_rows = rev_rows.loc[pd.to_datetime(rev_rows[end_col], errors="coerce") == max_end]

    latest_total_rev = rev_by_year[max(rev_by_year)] if rev_by_year else None

    def collect_axis(axis_keywords: tuple[str, ...]) -> list[dict[str, Any]]:
        bucket: dict[str, float] = {}
        for _, r in rev_rows.iterrows():
            val = clean_float(r[val_col])
            if val is None or val <= 0:
                continue
            for dc in dim_cols:
                raw_d = r[dc]
                if pd.isna(raw_d):
                    continue
                s_d = str(raw_d)
                low = s_d.lower()
                if not any(k in low for k in axis_keywords):
                    continue
                # Extract member value from dict/string representation
                m = re.search(r"['\"]?([A-Za-z0-9_:-]+Member)['\"]?", s_d)
                label = _clean_member_label(m.group(1) if m else s_d)
                if not label or len(label) < 2 or len(label) > 48:
                    continue
                if re.search(r"eliminat|intersegment|corporate|unallocated|total|consolidated", label, re.I):
                    continue
                bucket[label] = max(bucket.get(label, 0.0), val)
        if len(bucket) < 2:
            return []
        total = sum(bucket.values())
        if latest_total_rev and (total < latest_total_rev * 0.65 or total > latest_total_rev * 1.35):
            # Avoid double-counting overlapping hierarchies
            return []
        items = sorted(bucket.items(), key=lambda kv: kv[1], reverse=True)[:5]
        denom = sum(v for _, v in items)
        return [
            {
                "name": name,
                "revenueUsdM": clean_float(val / 1e6, 1),
                "sharePct": clean_float((val / denom) * 100.0, 1),
                "operatingMarginPct": None,
                "growthPct": None,
            }
            for name, val in items
        ]

    segments = collect_axis(("productorservice", "businesssegments", "operatingsegments", "product", "segment"))
    geos = collect_axis(("geographical", "statementgeographical", "country", "region"))
    return segments, geos


# ---------------------------------------------------------------------------
# 2. yfinance Market, 10Y Split-Race, Estimates, Multiples & Ownership
# ---------------------------------------------------------------------------


def build_10y_race(ticker: str) -> dict[str, Any]:
    """10-year weekly Total-Return race ($10,000 invested in stock vs SPY) + max historical drawdown."""
    hist_stock = yf.Ticker(ticker).history(period="10y", interval="1wk", auto_adjust=True)
    hist_spy = yf.Ticker("SPY").history(period="10y", interval="1wk", auto_adjust=True)

    if hist_stock.empty or "Close" not in hist_stock.columns:
        raise RuntimeError(f"yfinance returned no 10-year price history for {ticker}")

    s_close = hist_stock["Close"].dropna()
    s_close.index = pd.to_datetime(s_close.index).tz_localize(None)
    s_close = s_close.sort_index()

    spy_close = hist_spy["Close"].dropna() if not hist_spy.empty else pd.Series(dtype=float)
    if len(spy_close):
        spy_close.index = pd.to_datetime(spy_close.index).tz_localize(None)
        spy_close = spy_close.sort_index()

    aligned = pd.DataFrame({"stock": s_close}).join(pd.DataFrame({"spy": spy_close}), how="left")
    aligned["spy"] = aligned["spy"].ffill().bfill()
    aligned = aligned.dropna(subset=["stock"])

    s0 = float(aligned["stock"].iloc[0])
    spy0 = float(aligned["spy"].iloc[0]) if aligned["spy"].notna().any() else None

    points = []
    running_peak = -1.0
    running_peak_date = None
    running_peak_idx = 0
    max_dd_pct = 0.0
    max_dd_peak_date = None
    max_dd_trough_date = None
    max_dd_trough_usd = 10000.0
    max_dd_peak_idx = 0
    max_dd_trough_idx = 0

    for idx, (dt, row) in enumerate(aligned.iterrows()):
        date_str = dt.strftime("%Y-%m-%d")
        st_usd = 10000.0 * (float(row["stock"]) / s0)
        sp_usd = 10000.0 * (float(row["spy"]) / spy0) if (spy0 and pd.notna(row["spy"])) else None
        points.append(
            {
                "date": date_str,
                "stockUsd": round(st_usd, 2),
                "spyUsd": round(sp_usd, 2) if sp_usd is not None else None,
            }
        )
        if st_usd > running_peak:
            running_peak = st_usd
            running_peak_date = date_str
            running_peak_idx = idx
        dd = (st_usd / running_peak - 1.0) * 100.0
        if dd < max_dd_pct:
            max_dd_pct = dd
            max_dd_peak_date = running_peak_date
            max_dd_trough_date = date_str
            max_dd_trough_usd = st_usd
            max_dd_peak_idx = running_peak_idx
            max_dd_trough_idx = idx

    start_dt = aligned.index[0]
    end_dt = aligned.index[-1]
    years = max(0.5, (end_dt - start_dt).days / 365.25)

    stock_end = points[-1]["stockUsd"]
    spy_end = points[-1]["spyUsd"]

    return {
        "initialInvestmentUsd": 10000,
        "startDate": start_dt.strftime("%Y-%m-%d"),
        "endDate": end_dt.strftime("%Y-%m-%d"),
        "years": round(years, 2),
        "stockEndUsd": round(stock_end, 0),
        "spyEndUsd": round(spy_end, 0) if spy_end is not None else None,
        "stockTotalReturnPct": round((stock_end / 10000.0 - 1.0) * 100.0, 1),
        "spyTotalReturnPct": round((spy_end / 10000.0 - 1.0) * 100.0, 1) if spy_end is not None else None,
        "stockCagrPct": compute_cagr(10000.0, stock_end, years),
        "spyCagrPct": compute_cagr(10000.0, spy_end, years) if spy_end is not None else None,
        "outperformanceUsd": round(stock_end - spy_end, 0) if spy_end is not None else None,
        "maxDrawdown": {
            "peakDate": max_dd_peak_date,
            "troughDate": max_dd_trough_date,
            "pct": round(max_dd_pct, 1),
            "troughPortfolioUsd": round(max_dd_trough_usd, 0),
            "peakIndex": max_dd_peak_idx,
            "troughIndex": max_dd_trough_idx,
        }
        if max_dd_trough_date
        else None,
        "points": points,
    }


def fetch_risk_free_rate_pct() -> float:
    try:
        tnx = yf.Ticker("^TNX").history(period="5d")
        if not tnx.empty:
            val = clean_float(tnx["Close"].iloc[-1])
            if val is not None and 0.5 <= val <= 10.0:
                return val
    except Exception:
        pass
    return 4.2


def enrich_with_yfinance_financials_if_needed(df: pd.DataFrame, yt: yf.Ticker) -> pd.DataFrame:
    """Fill missing recent years or fallback if EDGAR returned < 4 years."""
    if len(df) >= 5 and df["revenue"].notna().sum() >= 5:
        return df

    inc = yt.financials
    bs = yt.balance_sheet
    cf = yt.cashflow
    if inc is None or inc.empty:
        return df

    def pick(frame: pd.DataFrame | None, col: Any, names: list[str]) -> float | None:
        if frame is None or frame.empty or col not in frame.columns:
            return None
        for n in names:
            if n in frame.index:
                v = clean_float(frame.loc[n, col])
                if v is not None:
                    return v
        return None

    existing_years = set(df["year"].tolist()) if "year" in df.columns and len(df) else set()
    extra = []
    for col in inc.columns:
        try:
            yr = int(pd.to_datetime(col).year)
        except Exception:
            continue
        if yr in existing_years:
            continue
        rev = pick(inc, col, ["Total Revenue", "Operating Revenue"])
        ebit = pick(inc, col, ["Operating Income", "EBIT"])
        ni = pick(inc, col, ["Net Income", "Net Income Common Stockholders"])
        ocf = pick(cf, col, ["Operating Cash Flow", "Cash Flow From Continuing Operating Activities"])
        capex = pick(cf, col, ["Capital Expenditure"])
        cx_abs = abs(capex) if capex is not None else None
        fcf = pick(cf, col, ["Free Cash Flow"])
        if fcf is None and ocf is not None and cx_abs is not None:
            fcf = ocf - cx_abs
        da = pick(cf, col, ["Depreciation And Amortization", "Depreciation"])
        ebitda = pick(inc, col, ["EBITDA"]) or ((ebit + abs(da)) if (ebit is not None and da is not None) else None)
        extra.append(
            {
                "year": yr,
                "revenue": rev,
                "ebit": ebit,
                "net_income": ni,
                "ocf": ocf,
                "capex": cx_abs,
                "fcf": fcf,
                "da": abs(da) if da is not None else None,
                "ebitda": ebitda,
                "total_debt": pick(bs, col, ["Total Debt"]),
                "cash": pick(bs, col, ["Cash Cash Equivalents And Short Term Investments", "Cash And Cash Equivalents"]),
                "interest_expense": abs(pick(inc, col, ["Interest Expense"]) or 0) or None,
                "assets": pick(bs, col, ["Total Assets"]),
                "liabilities": pick(bs, col, ["Total Liabilities Net Minority Interest"]),
                "equity": pick(bs, col, ["Stockholders Equity", "Common Stock Equity"]),
                "shares": pick(inc, col, ["Diluted Average Shares", "Basic Average Shares"]),
                "sbc": abs(pick(cf, col, ["Stock Based Compensation"]) or 0) or None,
                "buybacks": abs(pick(cf, col, ["Repurchase Of Capital Stock"]) or 0) or None,
                "dividends_paid": abs(pick(cf, col, ["Cash Dividends Paid"]) or 0) or None,
                "tax_expense": pick(inc, col, ["Tax Provision"]),
                "pretax_income": pick(inc, col, ["Pretax Income"]),
            }
        )
    if not extra:
        return df
    combined = pd.concat([df, pd.DataFrame(extra)], ignore_index=True)
    return combined.sort_values("year").drop_duplicates(subset=["year"], keep="first").reset_index(drop=True)


def extract_2y_estimates(yt: yf.Ticker, last_rev_m: float | None, last_fcf_margin: float | None, last_year: int) -> list[dict[str, Any]]:
    """Extract 2-year forward revenue/EPS estimates from yfinance; project FCF transparently using TTM FCF margin."""
    estimates: list[dict[str, Any]] = []
    try:
        rev_est = yt.revenue_estimate
        if rev_est is not None and not rev_est.empty:
            avg_col = next((c for c in rev_est.columns if str(c).lower() == "avg"), rev_est.columns[0])
            for idx_name in ["0y", "+1y"]:
                if idx_name in rev_est.index:
                    r_val = clean_float(rev_est.loc[idx_name, avg_col])
                    if r_val and r_val > 0:
                        yr = last_year + (1 if idx_name == "0y" else 2)
                        r_m = round(r_val / 1e6, 1)
                        fcf_m = round(r_m * (last_fcf_margin / 100.0), 1) if last_fcf_margin is not None else None
                        estimates.append(
                            {
                                "year": yr,
                                "revenueUsdM": r_m,
                                "fcfUsdM": fcf_m,
                                "isEstimate": True,
                            }
                        )
    except Exception:
        pass
    return estimates


def compute_historical_multiples(
    clean_df: pd.DataFrame,
    ticker: str,
    info: dict[str, Any],
) -> dict[str, Any]:
    """
    Build 10-year historical valuation series (P/E, EV/EBITDA, FCF Yield, EV/Sales)
    from annual year-end prices + cleaned SEC fundamentals, plus current Forward/TTM multiples.
    """
    hist = yf.Ticker(ticker).history(period="12y", interval="1mo", auto_adjust=False)
    year_end_price: dict[int, float] = {}
    if not hist.empty and "Close" in hist.columns:
        h = hist["Close"].dropna()
        h.index = pd.to_datetime(h.index).tz_localize(None)
        for yr, grp in h.groupby(h.index.year):
            year_end_price[int(yr)] = float(grp.iloc[-1])

    pe_pts, ev_ebitda_pts, fcf_yield_pts, ev_sales_pts = [], [], [], []
    for _, row in clean_df.iterrows():
        yr = int(row["year"])
        px = year_end_price.get(yr)
        sh = clean_float(row.get("shares_clean")) or clean_float(row.get("shares"))
        if not px or not sh or sh <= 0:
            continue
        mcap = px * sh
        td = clean_float(row.get("total_debt")) or 0.0
        cash = clean_float(row.get("cash")) or 0.0
        ev = mcap + td - cash
        ni = clean_float(row.get("net_income"))
        ebitda = clean_float(row.get("ebitda_clean")) or clean_float(row.get("ebitda"))
        fcf = clean_float(row.get("fcf_clean")) or clean_float(row.get("fcf"))
        rev = clean_float(row.get("revenue"))

        if ni and ni > 0:
            pe = mcap / ni
            if 2.0 <= pe <= 150.0:
                pe_pts.append({"year": yr, "value": round(pe, 1)})
        if ebitda and ebitda > 0 and ev > 0:
            eve = ev / ebitda
            if 2.0 <= eve <= 100.0:
                ev_ebitda_pts.append({"year": yr, "value": round(eve, 1)})
        if fcf is not None and mcap > 0:
            fy = (fcf / mcap) * 100.0
            if -20.0 <= fy <= 25.0:
                fcf_yield_pts.append({"year": yr, "value": round(fy, 2)})
        if rev and rev > 0 and ev > 0:
            evs = ev / rev
            if 0.2 <= evs <= 60.0:
                ev_sales_pts.append({"year": yr, "value": round(evs, 2)})

    # Keep last 10 years
    pe_pts = pe_pts[-10:]
    ev_ebitda_pts = ev_ebitda_pts[-10:]
    fcf_yield_pts = fcf_yield_pts[-10:]
    ev_sales_pts = ev_sales_pts[-10:]

    cur_mcap = clean_float(info.get("marketCap"))
    cur_ev = clean_float(info.get("enterpriseValue"))
    cur_fwd_pe = clean_float(info.get("forwardPE"), 1) or clean_float(info.get("trailingPE"), 1)
    cur_ev_ebitda = clean_float(info.get("enterpriseToEbitda"), 1)
    cur_ev_sales = clean_float(info.get("enterpriseToRevenue"), 2)
    edgar_fcf_latest = clean_float(clean_df["fcf_clean"].dropna().iloc[-1]) if clean_df["fcf_clean"].notna().any() else None
    yf_fcf = clean_float(info.get("freeCashflow"))
    # Prefer SEC EDGAR FCF whenever yfinance diverges wildly (>35%) or is missing
    if edgar_fcf_latest is not None and (yf_fcf is None or abs(yf_fcf - edgar_fcf_latest) / max(abs(edgar_fcf_latest), 1.0) > 0.35):
        cur_fcf = edgar_fcf_latest
    else:
        cur_fcf = yf_fcf if yf_fcf is not None else edgar_fcf_latest
    cur_fcf_yield = round((cur_fcf / cur_mcap) * 100.0, 2) if (cur_fcf is not None and cur_mcap and cur_mcap > 0) else None

    # Determine whether company is unprofitable (EV/Sales only for unprofitable growth companies)
    latest_ni = clean_float(clean_df["net_income"].dropna().iloc[-1]) if "net_income" in clean_df and clean_df["net_income"].notna().any() else None
    is_unprofitable = (latest_ni is not None and latest_ni <= 0) or (cur_fwd_pe is None or cur_fwd_pe <= 0)

    def summarize(
        key: str,
        label: str,
        unit: str,
        pts: list[dict[str, Any]],
        current: float | None,
        higher_is_cheaper: bool = False,
    ) -> dict[str, Any]:
        vals = [p["value"] for p in pts]
        avg = round(float(np.mean(vals)), 2 if unit == "pct" else 1) if vals else None
        p25 = round(float(np.percentile(vals, 25)), 2 if unit == "pct" else 1) if len(vals) >= 3 else None
        p75 = round(float(np.percentile(vals, 75)), 2 if unit == "pct" else 1) if len(vals) >= 3 else None
        delta_pct = round(((current / avg) - 1.0) * 100.0, 1) if (current is not None and avg and avg != 0) else None
        cheaper = None
        if delta_pct is not None:
            cheaper = (delta_pct > 0) if higher_is_cheaper else (delta_pct < 0)
        return {
            "id": key,
            "label": label,
            "unit": unit,
            "current": current,
            "tenYearAvg": avg,
            "p25": p25,
            "p75": p75,
            "deltaVsAvgPct": delta_pct,
            "higherIsCheaper": higher_is_cheaper,
            "isCheaperThanAvg": cheaper,
            "series": pts,
        }

    metrics = []
    if is_unprofitable:
        metrics.append(summarize("ev_sales", "EV / Sales", "x", ev_sales_pts, cur_ev_sales, False))
        metrics.append(summarize("ev_ebitda", "EV / EBITDA", "x", ev_ebitda_pts, cur_ev_ebitda, False))
        metrics.append(summarize("fcf_yield", "Free Cash Flow Yield", "pct", fcf_yield_pts, cur_fcf_yield, True))
    else:
        metrics.append(summarize("forward_pe", "Forward P/E", "x", pe_pts, cur_fwd_pe, False))
        metrics.append(summarize("ev_ebitda", "EV / EBITDA", "x", ev_ebitda_pts, cur_ev_ebitda, False))
        metrics.append(summarize("fcf_yield", "Free Cash Flow Yield", "pct", fcf_yield_pts, cur_fcf_yield, True))

    return {
        "isUnprofitableGrowth": is_unprofitable,
        "metrics": metrics,
    }


def compute_scorecard_and_action_zone(
    info: dict[str, Any],
    clean_df: pd.DataFrame,
    valuation: dict[str, Any],
    roic_ttm: float | None,
    wacc_pct: float,
    op_margin_ttm: float | None,
    rev_cagr_10y: float | None,
    ni_cagr_10y: float | None,
    fcf_cagr_10y: float | None,
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    """
    Hard-compute:
      1. Objective quantitative Moat baseline (4 pillars, anti-inflationary 1-10)
      2. Quality Scorecard (XX/40 across 4 categories)
      3. Concrete Accumulation Zone & Verdict (BUY / HOLD – WAIT FOR PULLBACK / PASS)
    """
    # --- 1. Quantitative Moat Anchor (anti-inflationary: max 9 unless truly extreme, never blind 10/10 everywhere)
    gross_margin = (clean_float(info.get("grossMargins")) or 0.0) * 100.0
    op_m = op_margin_ttm or ((clean_float(info.get("operatingMargins")) or 0.0) * 100.0)
    spread = (roic_ttm - wacc_pct) if roic_ttm is not None else 0.0

    # Pricing Power (based on gross & operating margins)
    if gross_margin >= 68 and op_m >= 38:
        p_pricing = 9
    elif gross_margin >= 50 and op_m >= 25:
        p_pricing = 8
    elif gross_margin >= 38 and op_m >= 15:
        p_pricing = 7
    elif gross_margin >= 25:
        p_pricing = 6
    else:
        p_pricing = 5

    # Barriers to Replication (based on ROIC-WACC spread + scale)
    if spread >= 25:
        p_barriers = 9
    elif spread >= 15:
        p_barriers = 8
    elif spread >= 8:
        p_barriers = 7
    elif spread >= 3:
        p_barriers = 6
    else:
        p_barriers = 5

    # Switching Costs (margin stability + scale)
    ebit_m_series = clean_df["ebit_margin"].dropna() * 100.0 if "ebit_margin" in clean_df else pd.Series(dtype=float)
    margin_std = float(ebit_m_series.std()) if len(ebit_m_series) >= 4 else 6.0
    if margin_std <= 3.0 and op_m >= 25:
        p_switching = 9
    elif margin_std <= 5.5 and op_m >= 15:
        p_switching = 8
    elif margin_std <= 9.0:
        p_switching = 7
    else:
        p_switching = 6

    # Market Control / Network Effects (revenue growth + profitability)
    if (rev_cagr_10y or 0) >= 12 and op_m >= 30:
        p_market = 9
    elif (rev_cagr_10y or 0) >= 8 and op_m >= 20:
        p_market = 8
    elif (rev_cagr_10y or 0) >= 5:
        p_market = 7
    else:
        p_market = 6

    # Guarantee realistic differentiation (never flat 10/10 across all pillars)
    pillars = [
        {"id": "pricing_power", "label": "Pricing Power", "score": p_pricing},
        {"id": "barriers_to_replication", "label": "Barriers to Replication", "score": p_barriers},
        {"id": "switching_costs", "label": "Switching Costs", "score": p_switching},
        {"id": "market_control", "label": "Market Control", "score": p_market},
    ]
    # Ensure at least 1 pillar is <= 8 for analytical credibility (regulation / competition / tech shift)
    if all(p["score"] >= 9 for p in pillars):
        # Slightly moderate the pillar most exposed to regulation/competition
        pillars[3]["score"] = 8

    moat_avg = round(sum(p["score"] for p in pillars) / 4.0, 1)
    moat_verdict = "Wide" if moat_avg >= 7.8 else ("Narrow" if moat_avg >= 5.8 else "None")
    moat_data = {
        "pillars": pillars,
        "averageScore": moat_avg,
        "verdict": moat_verdict,
        "weakestPillarId": min(pillars, key=lambda x: x["score"])["id"],
    }

    # --- 2. Quality Scorecard (XX/40) ---
    div_yield_raw = clean_float(info.get("dividendYield")) or 0.0
    div_yield_pct = round(div_yield_raw if div_yield_raw > 0.25 else div_yield_raw * 100.0, 2)
    # Score Dividend Yield (0..10)
    if div_yield_pct >= 3.5:
        sc_div_yield = 9
    elif div_yield_pct >= 2.0:
        sc_div_yield = 8
    elif div_yield_pct >= 1.0:
        sc_div_yield = 6
    elif div_yield_pct >= 0.4:
        sc_div_yield = 5
    elif div_yield_pct > 0:
        sc_div_yield = 4
    else:
        sc_div_yield = 2

    # Dividend Growth (from dividends_paid series)
    div_cagr = None
    if "dividends_paid" in clean_df and clean_df["dividends_paid"].notna().sum() >= 4:
        d_ser = clean_df[["year", "dividends_paid"]].dropna()
        d_ser = d_ser[d_ser["dividends_paid"] > 0]
        if len(d_ser) >= 4:
            span = int(d_ser["year"].iloc[-1] - d_ser["year"].iloc[0])
            div_cagr = compute_cagr(float(d_ser["dividends_paid"].iloc[0]), float(d_ser["dividends_paid"].iloc[-1]), span)
    if div_cagr is None:
        sc_div_growth = 2 if div_yield_pct == 0 else 5
    elif div_cagr >= 14:
        sc_div_growth = 10
    elif div_cagr >= 10:
        sc_div_growth = 9
    elif div_cagr >= 7:
        sc_div_growth = 7
    elif div_cagr >= 4:
        sc_div_growth = 6
    else:
        sc_div_growth = 4

    # Earnings Growth (NI / FCF CAGR)
    eg = ni_cagr_10y if ni_cagr_10y is not None else (fcf_cagr_10y or 0.0)
    if eg >= 18:
        sc_earnings = 10
    elif eg >= 14:
        sc_earnings = 9
    elif eg >= 10:
        sc_earnings = 8
    elif eg >= 6:
        sc_earnings = 6
    elif eg > 0:
        sc_earnings = 4
    else:
        sc_earnings = 2

    sc_moat = int(round(moat_avg))
    total_score = sc_div_yield + sc_div_growth + sc_earnings + sc_moat

    scorecard = {
        "total": total_score,
        "maxTotal": 40,
        "categories": [
            {"id": "dividend_yield", "label": "Dividend Yield", "score": sc_div_yield, "metricText": fmt_pct(div_yield_pct)},
            {"id": "dividend_growth", "label": "Dividend Growth", "score": sc_div_growth, "metricText": fmt_pct(div_cagr) if div_cagr is not None else "No dividend"},
            {"id": "earnings_growth", "label": "Earnings Growth", "score": sc_earnings, "metricText": fmt_pct(eg) + " CAGR"},
            {"id": "competitive_moat", "label": "Competitive Moat", "score": sc_moat, "metricText": f"{moat_verdict} ({moat_avg}/10)"},
        ],
    }

    # --- 3. Concrete Action Zone based on historical multiple corridor ---
    cur_price = clean_float(info.get("currentPrice")) or clean_float(info.get("regularMarketPrice")) or 100.0
    primary = valuation["metrics"][0]  # Forward P/E (or EV/Sales if unprofitable)
    cur_m = primary.get("current")
    avg_m = primary.get("tenYearAvg")
    p25_m = primary.get("p25")

    if cur_m and avg_m and cur_m > 0 and avg_m > 0:
        # Target accumulation zone: between 25th percentile (or -20% vs avg) and -5% vs 10Y avg
        t_low_m = round(min(p25_m or avg_m * 0.80, avg_m * 0.85), 1)
        t_high_m = round(avg_m * 0.95, 1)
        if t_low_m >= t_high_m:
            t_low_m = round(avg_m * 0.80, 1)
        fair_mid = round(cur_price * (avg_m / cur_m), 2)
        zone_low = round(cur_price * (t_low_m / cur_m), 2)
        zone_high = round(cur_price * (t_high_m / cur_m), 2)
    else:
        t_low_m = cur_m
        t_high_m = cur_m
        fair_mid = cur_price
        zone_low = round(cur_price * 0.82, 2)
        zone_high = round(cur_price * 0.94, 2)

    # Verdict logic
    if total_score < 22 or moat_verdict == "None":
        verdict = "PASS"
    elif cur_price <= zone_high:
        verdict = "BUY"
    else:
        verdict = "HOLD – WAIT FOR PULLBACK"

    slider_min = round(min(zone_low, cur_price) * 0.82, 2)
    slider_max = round(max(zone_high, fair_mid, cur_price) * 1.18, 2)

    action_zone = {
        "verdict": verdict,
        "currentPrice": round(cur_price, 2),
        "fairValueMid": fair_mid,
        "targetZoneLow": zone_low,
        "targetZoneHigh": zone_high,
        "anchorMetricLabel": primary["label"],
        "currentMultiple": cur_m,
        "tenYearAvgMultiple": avg_m,
        "targetMultipleLow": t_low_m,
        "targetMultipleHigh": t_high_m,
        "sliderMin": slider_min,
        "sliderMax": slider_max,
    }
    return moat_data, scorecard, action_zone


# ---------------------------------------------------------------------------
# 3. Main Assembly & Facts Registry
# ---------------------------------------------------------------------------


def load_rows_from_app_export(app_export_path: Path) -> pd.DataFrame:
    """
    EU / non-US hybrid fallback: converts exported App Fundamentaldaten JSON
    (`fundamentaldatenRoh.zeilen` + `perioden`) into the canonical annual DataFrame
    when SEC EDGAR has no 10-K/20-F history (e.g. Hermes, LVMH, Sika, Straumann).
    """
    raw = json.loads(app_export_path.read_text(encoding="utf-8"))
    paket = raw.get("fundamentaldatenRoh") or raw
    perioden = paket.get("perioden") or []
    zeilen = paket.get("zeilen") or []
    if not perioden or not zeilen:
        return pd.DataFrame()

    z_by_id = {str(z.get("id")): z.get("werte") or {} for z in zeilen if z.get("id")}
    # Scale factor: App rows store monetary amounts in millions -> convert to raw USD for validator
    def val_usd(row_id: str, iso: str, scale: float = 1e6) -> float | None:
        v = clean_float(z_by_id.get(row_id, {}).get(iso))
        return v * scale if v is not None else None

    rows = []
    for p in perioden:
        iso = str(p.get("iso") or "")
        if p.get("istLtm") or p.get("istNtm") or p.get("istSchaetzung"):
            continue
        m = re.match(r"^(\d{4})-\d{2}-\d{2}$", iso)
        if not m:
            continue
        yr = int(m.group(1))
        rev = val_usd("umsatz", iso)
        ebit = val_usd("ebit", iso)
        ni = val_usd("nettogewinn", iso)
        ocf = val_usd("ocf", iso)
        capex_v = val_usd("capex", iso)
        capex_abs = abs(capex_v) if capex_v is not None else None
        fcf = val_usd("fcf", iso) or ((ocf - capex_abs) if (ocf is not None and capex_abs is not None) else None)
        ebitda = val_usd("ebitda", iso)
        rows.append(
            {
                "year": yr,
                "revenue": rev,
                "ebit": ebit,
                "net_income": ni,
                "ocf": ocf,
                "capex": capex_abs,
                "fcf": fcf,
                "da": (ebitda - ebit) if (ebitda is not None and ebit is not None and ebitda > ebit) else None,
                "ebitda": ebitda,
                "total_debt": val_usd("schulden_gesamt", iso) or val_usd("gesamtverschuldung", iso),
                "cash": val_usd("bargeld", iso) or val_usd("cash", iso),
                "interest_expense": abs(val_usd("zinsaufwand", iso) or 0) or None,
                "assets": val_usd("bilanzsumme", iso),
                "liabilities": None,
                "equity": val_usd("eigenkapital", iso),
                "shares": val_usd("aktienanzahl", iso, scale=1e6),
                "sbc": abs(val_usd("sbc", iso) or 0) or None,
                "buybacks": abs(val_usd("aktienrueckkaeufe", iso) or 0) or None,
                "dividends_paid": abs(val_usd("dividenden_gezahlt", iso) or 0) or None,
                "tax_expense": None,
                "pretax_income": None,
            }
        )
    if not rows:
        return pd.DataFrame()
    return pd.DataFrame(rows).sort_values("year").drop_duplicates(subset=["year"], keep="last").reset_index(drop=True)


def build_fundamentals_json(ticker: str, app_export_path: Path | None = None) -> dict[str, Any]:
    ticker = ticker.strip().upper()
    yt = yf.Ticker(ticker)
    info = yt.info or {}
    company_name = info.get("shortName") or info.get("longName") or ticker
    # Clean legal suffixes for smoother speech
    clean_name = re.sub(r",?\s*(Incorporated|Inc\.?|Corporation|Corp\.?|Company|Co\.?|PLC|N\.V\.|Ltd\.?)$", "", str(company_name), flags=re.I).strip()

    # 1) EDGAR data + QC Validator
    try:
        raw_df, edgar_meta = fetch_edgartools_data(ticker)
    except Exception as exc:
        raw_df = pd.DataFrame()
        edgar_meta = {"cik": "", "edgarName": clean_name, "sicDescription": "", "segments": [], "geographies": [], "edgarNotes": [f"edgartools error: {exc}"]}

    raw_df = enrich_with_yfinance_financials_if_needed(raw_df, yt)
    if (raw_df.empty or len(raw_df) < 5) and app_export_path and app_export_path.exists():
        app_df = load_rows_from_app_export(app_export_path)
        if not app_df.empty:
            raw_df = pd.concat([raw_df, app_df], ignore_index=True).sort_values("year").drop_duplicates(subset=["year"], keep="first").reset_index(drop=True)
            edgar_meta["edgarNotes"].append(f"Merged {len(app_df)} annual rows from --app-export fallback (EU/hybrid mode).")
    if raw_df.empty:
        raise RuntimeError(f"Could not retrieve financial statements for {ticker} from EDGAR, yfinance, or --app-export.")

    clean_df, qc_report = validate_sec_dataframe(
        raw_df,
        config=ValidateConfig(apply_corrections=True, ticker=ticker),
    )

    # 2) Chapter 1: 10Y Split-Race
    race = build_10y_race(ticker)

    # 3) Chapter 4: Fundamentals & Cash Machine (10Y window + TTM + 2Y estimates)
    valid_cagr_df = clean_df.loc[~clean_df["exclude_from_cagr"]] if "exclude_from_cagr" in clean_df else clean_df
    recent_10 = clean_df.tail(10).copy()

    def series_cagr(col: str, frame: pd.DataFrame = valid_cagr_df) -> float | None:
        if col not in frame:
            return None
        s = frame[["year", col]].dropna()
        s = s[s[col] > 0].tail(10)
        if len(s) < 2:
            return None
        span = int(s["year"].iloc[-1] - s["year"].iloc[0])
        return compute_cagr(float(s[col].iloc[0]), float(s[col].iloc[-1]), span)

    rev_cagr_10y = series_cagr("revenue")
    fcf_cagr_10y = series_cagr("fcf_clean")
    ni_cagr_10y = series_cagr("net_income")

    last_row = recent_10.iloc[-1]
    last_year = int(last_row["year"])
    edgar_rev_latest = clean_float(last_row.get("revenue"))
    yf_rev = clean_float(info.get("totalRevenue"))
    rev_raw_ttm = edgar_rev_latest if (edgar_rev_latest is not None and (yf_rev is None or abs(yf_rev - edgar_rev_latest) / max(abs(edgar_rev_latest), 1.0) > 0.35)) else (yf_rev or edgar_rev_latest or 0.0)
    rev_ttm_m = clean_float(rev_raw_ttm / 1e6, 1)

    edgar_fcf_latest_4 = clean_float(last_row.get("fcf_clean"))
    yf_fcf_4 = clean_float(info.get("freeCashflow"))
    fcf_raw_ttm = edgar_fcf_latest_4 if (edgar_fcf_latest_4 is not None and (yf_fcf_4 is None or abs(yf_fcf_4 - edgar_fcf_latest_4) / max(abs(edgar_fcf_latest_4), 1.0) > 0.35)) else (yf_fcf_4 if yf_fcf_4 is not None else edgar_fcf_latest_4)
    fcf_ttm_m = clean_float(fcf_raw_ttm / 1e6, 1) if fcf_raw_ttm is not None else None

    edgar_ni_latest = clean_float(last_row.get("net_income"))
    yf_ni = clean_float(info.get("netIncomeToCommon"))
    ni_raw_ttm = edgar_ni_latest if (edgar_ni_latest is not None and (yf_ni is None or abs(yf_ni - edgar_ni_latest) / max(abs(edgar_ni_latest), 1.0) > 0.45)) else (yf_ni if yf_ni is not None else edgar_ni_latest)
    ni_ttm_m = clean_float(ni_raw_ttm / 1e6, 1) if ni_raw_ttm is not None else None
    ebit_raw_ttm = clean_float(last_row.get("ebit"))

    fcf_conv_ni_pct = round((fcf_ttm_m / ni_ttm_m) * 100.0, 1) if (fcf_ttm_m and ni_ttm_m and ni_ttm_m > 0) else None
    fcf_margin_ttm_pct = round((fcf_ttm_m / rev_ttm_m) * 100.0, 1) if (fcf_ttm_m and rev_ttm_m and rev_ttm_m > 0) else None

    op_margin_ttm = clean_float((info.get("operatingMargins") or 0) * 100.0, 1) if info.get("operatingMargins") is not None else clean_float((last_row.get("ebit_margin") or 0) * 100.0, 1)
    net_margin_ttm = clean_float((info.get("profitMargins") or 0) * 100.0, 1) if info.get("profitMargins") is not None else clean_float((last_row.get("net_margin") or 0) * 100.0, 1)

    estimates_2y = extract_2y_estimates(yt, rev_ttm_m, fcf_margin_ttm_pct, last_year)

    series_rev_fcf = [
        {
            "year": int(r["year"]),
            "revenueUsdM": clean_float(r["revenue"] / 1e6, 1) if pd.notna(r.get("revenue")) else None,
            "fcfUsdM": clean_float(r["fcf_clean"] / 1e6, 1) if pd.notna(r.get("fcf_clean")) else None,
            "isEstimate": False,
        }
        for _, r in recent_10.iterrows()
    ] + estimates_2y

    series_margins = [
        {
            "year": int(r["year"]),
            "operatingMarginPct": clean_float(r["ebit_margin"] * 100.0, 1) if pd.notna(r.get("ebit_margin")) else None,
            "netMarginPct": clean_float(r["net_margin"] * 100.0, 1) if pd.notna(r.get("net_margin")) else None,
            "isEstimate": False,
        }
        for _, r in recent_10.iterrows()
        if pd.notna(r.get("ebit_margin")) or pd.notna(r.get("net_margin"))
    ]

    # ROIC & WACC
    rf_pct = fetch_risk_free_rate_pct()
    beta = clean_float(info.get("beta")) or 1.0
    beta = max(0.5, min(2.0, beta))
    cost_of_equity = rf_pct + beta * 5.0
    total_debt_latest = clean_float(info.get("totalDebt")) or clean_float(last_row.get("total_debt")) or 0.0
    cash_latest = clean_float(info.get("totalCash")) or clean_float(last_row.get("cash")) or 0.0
    mcap_latest = clean_float(info.get("marketCap")) or 1.0
    interest_latest = clean_float(last_row.get("interest_expense"))
    cost_of_debt_pre = (interest_latest / total_debt_latest * 100.0) if (interest_latest and total_debt_latest > 0) else (rf_pct + 1.2)
    cost_of_debt_pre = max(2.0, min(10.0, cost_of_debt_pre))
    eff_tax = 0.21
    if pd.notna(last_row.get("tax_expense")) and pd.notna(last_row.get("pretax_income")) and float(last_row["pretax_income"]) > 0:
        t_rate = float(last_row["tax_expense"]) / float(last_row["pretax_income"])
        if 0.05 <= t_rate <= 0.35:
            eff_tax = t_rate
    cap_total = mcap_latest + total_debt_latest
    wacc_pct = round(
        (mcap_latest / cap_total) * cost_of_equity + (total_debt_latest / cap_total) * cost_of_debt_pre * (1.0 - eff_tax),
        1,
    )
    wacc_pct = max(6.0, min(14.0, wacc_pct))

    roic_series = []
    for _, r in recent_10.iterrows():
        eb = clean_float(r.get("ebit"))
        eq = clean_float(r.get("equity_clean")) or clean_float(r.get("equity"))
        td = clean_float(r.get("total_debt")) or 0.0
        cs = clean_float(r.get("cash")) or 0.0
        if eb is None or eq is None:
            continue
        inv_cap = eq + td - cs
        # For asset-light buyback machines with tiny/negative net equity, fall back to equity + debt
        if inv_cap <= 0:
            inv_cap = eq + td
        if inv_cap <= 0:
            continue
        nopat = eb * (1.0 - eff_tax)
        roic_val = (nopat / inv_cap) * 100.0
        if -50.0 <= roic_val <= 150.0:
            roic_series.append({"year": int(r["year"]), "roicPct": round(roic_val, 1)})

    roic_ttm = roic_series[-1]["roicPct"] if roic_series else None
    value_spread_pp = round(roic_ttm - wacc_pct, 1) if roic_ttm is not None else None
    capex_ttm_m = clean_float((last_row.get("capex") or 0) / 1e6, 1) if pd.notna(last_row.get("capex")) else None
    capex_pct_rev = round((capex_ttm_m / rev_ttm_m) * 100.0, 1) if (capex_ttm_m is not None and rev_ttm_m and rev_ttm_m > 0) else None

    # 4) Chapter 5: Capital Allocation, Balance Sheet & Ownership
    share_series = [
        {"year": int(r["year"]), "sharesM": round(float(r["shares_clean"]) / 1e6, 1)}
        for _, r in recent_10.iterrows()
        if pd.notna(r.get("shares_clean")) and float(r["shares_clean"]) > 0
    ]
    share_cagr = None
    if len(share_series) >= 2:
        span = share_series[-1]["year"] - share_series[0]["year"]
        share_cagr = compute_cagr(share_series[0]["sharesM"], share_series[-1]["sharesM"], span)

    sbc_ttm_m = clean_float((last_row.get("sbc") or 0) / 1e6, 1) if pd.notna(last_row.get("sbc")) else None
    buybacks_ttm_m = clean_float((last_row.get("buybacks") or 0) / 1e6, 1) if pd.notna(last_row.get("buybacks")) else None
    div_paid_ttm_m = clean_float((last_row.get("dividends_paid") or 0) / 1e6, 1) if pd.notna(last_row.get("dividends_paid")) else None

    total_debt_m = round(total_debt_latest / 1e6, 1)
    cash_m = round(cash_latest / 1e6, 1)
    net_debt_m = round(total_debt_m - cash_m, 1)
    ebitda_ttm_m = clean_float((info.get("ebitda") or last_row.get("ebitda_clean") or 0) / 1e6, 1)
    net_debt_ebitda = round(net_debt_m / ebitda_ttm_m, 2) if (ebitda_ttm_m and ebitda_ttm_m > 0) else None
    if net_debt_ebitda is None:
        nd_status = "yellow"
    elif net_debt_ebitda <= 1.5:
        nd_status = "green"
    elif net_debt_ebitda <= 3.0:
        nd_status = "yellow"
    else:
        nd_status = "red"

    interest_cov = round(ebit_raw_ttm / interest_latest, 1) if (ebit_raw_ttm and interest_latest and interest_latest > 0) else None

    inst_pct = clean_float((info.get("heldPercentInstitutions") or 0) * 100.0, 1) if info.get("heldPercentInstitutions") is not None else None
    insider_pct = clean_float((info.get("heldPercentInsiders") or 0) * 100.0, 1) if info.get("heldPercentInsiders") is not None else None
    top_holders = []
    try:
        ih = yt.institutional_holders
        if ih is not None and not ih.empty:
            for _, hr in ih.head(3).iterrows():
                h_name = str(hr.get("Holder") or hr.iloc[0])
                h_pct_raw = clean_float(hr.get("pctHeld") or hr.get("% Out"))
                h_pct = round(h_pct_raw * 100.0, 1) if (h_pct_raw is not None and h_pct_raw <= 1.0) else clean_float(h_pct_raw, 1)
                top_holders.append({"name": h_name, "pct": h_pct})
    except Exception:
        pass

    # 5) Chapter 6: Valuation Corridor
    valuation = compute_historical_multiples(clean_df, ticker, info)

    # 6) Chapter 3 + 7: Moat Anchors, Scorecard & Action Zone
    moat_data, scorecard, action_zone = compute_scorecard_and_action_zone(
        info=info,
        clean_df=clean_df,
        valuation=valuation,
        roic_ttm=roic_ttm,
        wacc_pct=wacc_pct,
        op_margin_ttm=op_margin_ttm,
        rev_cagr_10y=rev_cagr_10y,
        ni_cagr_10y=ni_cagr_10y,
        fcf_cagr_10y=fcf_cagr_10y,
    )

    # 7) Build Flat Facts Lookup Table (strict single source of truth for LLM & verifier)
    facts: dict[str, dict[str, Any]] = {}

    def add_fact(fid: str, label: str, value: float | None, text: str, unit: str) -> None:
        if unit != "text" and value is None:
            return
        facts[fid] = {"id": fid, "label": label, "value": value, "text": text, "unit": unit}

    add_fact("ch1.invest", "Initial investment", 10000, "$10,000", "usd")
    add_fact("ch1.stock_end", "10Y stock portfolio value", race["stockEndUsd"], fmt_usd(race["stockEndUsd"]), "usd")
    add_fact("ch1.stock_cagr", "10Y stock CAGR", race["stockCagrPct"], fmt_pct(race["stockCagrPct"]), "pct")
    add_fact("ch1.stock_return", "10Y total return", race["stockTotalReturnPct"], fmt_pct(race["stockTotalReturnPct"]), "pct")
    add_fact("ch1.spy_end", "10Y S&P 500 portfolio value", race["spyEndUsd"], fmt_usd(race["spyEndUsd"]), "usd")
    add_fact("ch1.spy_cagr", "10Y S&P 500 CAGR", race["spyCagrPct"], fmt_pct(race["spyCagrPct"]), "pct")
    if race["maxDrawdown"]:
        add_fact("ch1.drawdown_pct", "Largest historical drawdown", race["maxDrawdown"]["pct"], fmt_pct(race["maxDrawdown"]["pct"]), "pct")
        add_fact("ch1.drawdown_usd", "Portfolio value at drawdown trough", race["maxDrawdown"]["troughPortfolioUsd"], fmt_usd(race["maxDrawdown"]["troughPortfolioUsd"]), "usd")

    for i, seg in enumerate(edgar_meta["segments"]):
        add_fact(f"ch2.seg.{i}", f"Segment share: {seg['name']}", seg["sharePct"], fmt_pct(seg["sharePct"]), "pct")
    for i, geo in enumerate(edgar_meta["geographies"]):
        add_fact(f"ch2.geo.{i}", f"Region share: {geo['name']}", geo["sharePct"], fmt_pct(geo["sharePct"]), "pct")

    add_fact("ch3.moat_avg", "Moat average score", moat_data["averageScore"], f"{moat_data['averageScore']}/10", "score")
    for p in moat_data["pillars"]:
        add_fact(f"ch3.{p['id']}", p["label"], p["score"], f"{p['score']}/10", "score")

    add_fact("ch4.rev_ttm", "TTM Revenue", rev_ttm_m * 1e6 if rev_ttm_m else None, fmt_usd(rev_ttm_m * 1e6 if rev_ttm_m else None), "usd")
    add_fact("ch4.rev_cagr_10y", "10Y Revenue CAGR", rev_cagr_10y, fmt_pct(rev_cagr_10y), "pct")
    add_fact("ch4.fcf_ttm", "TTM Free Cash Flow", fcf_ttm_m * 1e6 if fcf_ttm_m else None, fmt_usd(fcf_ttm_m * 1e6 if fcf_ttm_m else None), "usd")
    add_fact("ch4.fcf_cagr_10y", "10Y FCF CAGR", fcf_cagr_10y, fmt_pct(fcf_cagr_10y), "pct")
    add_fact("ch4.fcf_conversion", "FCF Conversion (FCF / Net Income)", fcf_conv_ni_pct, fmt_pct(fcf_conv_ni_pct), "pct")
    add_fact("ch4.fcf_margin", "TTM FCF Margin", fcf_margin_ttm_pct, fmt_pct(fcf_margin_ttm_pct), "pct")
    for est in estimates_2y:
        add_fact(f"ch4.rev_est_{est['year']}", f"FY{est['year']} Consensus Revenue Estimate", est["revenueUsdM"] * 1e6, fmt_usd(est["revenueUsdM"] * 1e6), "usd")
    add_fact("ch4.op_margin_ttm", "TTM Operating Margin", op_margin_ttm, fmt_pct(op_margin_ttm), "pct")
    add_fact("ch4.net_margin_ttm", "TTM Net Margin", net_margin_ttm, fmt_pct(net_margin_ttm), "pct")
    add_fact("ch4.roic_ttm", "ROIC", roic_ttm, fmt_pct(roic_ttm), "pct")
    add_fact("ch4.wacc", "WACC", wacc_pct, fmt_pct(wacc_pct), "pct")
    add_fact("ch4.value_spread", "ROIC vs WACC Value Spread", value_spread_pp, f"{value_spread_pp:+.1f} percentage points" if value_spread_pp is not None else "N/A", "pp")
    add_fact("ch4.capex_ttm", "TTM CapEx", capex_ttm_m * 1e6 if capex_ttm_m else None, fmt_usd(capex_ttm_m * 1e6 if capex_ttm_m else None), "usd")
    add_fact("ch4.capex_pct_rev", "CapEx as % of Revenue", capex_pct_rev, fmt_pct(capex_pct_rev), "pct")

    add_fact("ch5.share_cagr", "Annual Share Count Change", share_cagr, fmt_pct(share_cagr, signed=True), "pct")
    add_fact("ch5.buybacks_ttm", "Annual Share Buybacks", buybacks_ttm_m * 1e6 if buybacks_ttm_m else None, fmt_usd(buybacks_ttm_m * 1e6 if buybacks_ttm_m else None), "usd")
    add_fact("ch5.sbc_ttm", "Annual Stock-Based Compensation", sbc_ttm_m * 1e6 if sbc_ttm_m else None, fmt_usd(sbc_ttm_m * 1e6 if sbc_ttm_m else None), "usd")
    add_fact("ch5.total_debt", "Total Debt", total_debt_m * 1e6, fmt_usd(total_debt_m * 1e6), "usd")
    add_fact("ch5.cash", "Cash & Short-Term Investments", cash_m * 1e6, fmt_usd(cash_m * 1e6), "usd")
    add_fact("ch5.net_debt_ebitda", "Net Debt / EBITDA", net_debt_ebitda, fmt_mult(net_debt_ebitda), "x")
    add_fact("ch5.interest_cov", "Interest Coverage", interest_cov, fmt_mult(interest_cov), "x")
    add_fact("ch5.inst_pct", "Institutional Ownership", inst_pct, fmt_pct(inst_pct), "pct")
    add_fact("ch5.insider_pct", "Insider Ownership", insider_pct, fmt_pct(insider_pct), "pct")

    for m in valuation["metrics"]:
        u = m["unit"]
        fmt = (lambda v: fmt_pct(v)) if u == "pct" else (lambda v: fmt_mult(v))
        add_fact(f"ch6.{m['id']}_cur", f"Current {m['label']}", m["current"], fmt(m["current"]), u)
        add_fact(f"ch6.{m['id']}_avg", f"10Y Avg {m['label']}", m["tenYearAvg"], fmt(m["tenYearAvg"]), u)
        add_fact(f"ch6.{m['id']}_delta", f"{m['label']} vs 10Y Avg", m["deltaVsAvgPct"], fmt_pct(m["deltaVsAvgPct"], signed=True), "pct")

    add_fact("ch7.score_total", "Quality Scorecard Total", scorecard["total"], f"{scorecard['total']}/40", "score")
    for cat in scorecard["categories"]:
        add_fact(f"ch7.sc_{cat['id']}", f"Scorecard {cat['label']}", cat["score"], f"{cat['score']}/10", "score")
    add_fact("ch7.current_price", "Current Share Price", action_zone["currentPrice"], f"${action_zone['currentPrice']:.2f}", "usd")
    add_fact("ch7.zone_low", "Target Accumulation Zone Low", action_zone["targetZoneLow"], f"${action_zone['targetZoneLow']:.0f}", "usd")
    add_fact("ch7.zone_high", "Target Accumulation Zone High", action_zone["targetZoneHigh"], f"${action_zone['targetZoneHigh']:.0f}", "usd")
    add_fact("ch7.target_mult_low", "Target Multiple Low", action_zone["targetMultipleLow"], fmt_mult(action_zone["targetMultipleLow"]), "x")
    add_fact("ch7.target_mult_high", "Target Multiple High", action_zone["targetMultipleHigh"], fmt_mult(action_zone["targetMultipleHigh"]), "x")

    payload = {
        "schemaVersion": 2,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "ticker": ticker,
        "companyName": clean_name,
        "sector": info.get("sector") or edgar_meta.get("sicDescription") or "",
        "industry": info.get("industry") or "",
        "businessSummary": (info.get("longBusinessSummary") or "")[:3000],
        "website": info.get("website") or "",
        "currency": info.get("currency") or "USD",
        "marketCapUsd": clean_float(info.get("marketCap")),
        "currentPrice": action_zone["currentPrice"],
        "cik": edgar_meta.get("cik", ""),
        "qcSummary": {
            "nYears": qc_report.n_rows,
            "dataFeedErrors": len(qc_report.data_feed_errors),
            "accountingShifts": len(qc_report.accounting_shifts),
            "oneTimeEffects": len(qc_report.one_time_effects),
            "excludedCagrYears": qc_report.exclude_from_cagr_years,
            "correctionsApplied": qc_report.corrections_applied,
            "edgarNotes": edgar_meta.get("edgarNotes", []),
        },
        "chapter1": race,
        "chapter2": {
            "segments": edgar_meta["segments"],
            "geographies": edgar_meta["geographies"],
            "grossMarginPct": clean_float((info.get("grossMargins") or 0) * 100.0, 1) if info.get("grossMargins") is not None else None,
            "operatingMarginPct": op_margin_ttm,
            "netMarginPct": net_margin_ttm,
        },
        "chapter3": moat_data,
        "chapter4": {
            "revenueTtmUsdM": rev_ttm_m,
            "revenueCagr10yPct": rev_cagr_10y,
            "fcfTtmUsdM": fcf_ttm_m,
            "fcfCagr10yPct": fcf_cagr_10y,
            "fcfConversionNetIncomePct": fcf_conv_ni_pct,
            "fcfMarginTtmPct": fcf_margin_ttm_pct,
            "operatingMarginTtmPct": op_margin_ttm,
            "netMarginTtmPct": net_margin_ttm,
            "roicTtmPct": roic_ttm,
            "waccPct": wacc_pct,
            "valueSpreadPp": value_spread_pp,
            "capexTtmUsdM": capex_ttm_m,
            "capexPctOfRevenue": capex_pct_rev,
            "seriesRevFcf": series_rev_fcf,
            "seriesMargins": series_margins,
            "seriesRoic": roic_series,
        },
        "chapter5": {
            "shareCountSeries": share_series,
            "shareCountCagrPct": share_cagr,
            "buybacksTtmUsdM": buybacks_ttm_m,
            "sbcTtmUsdM": sbc_ttm_m,
            "dividendsPaidTtmUsdM": div_paid_ttm_m,
            "totalDebtUsdM": total_debt_m,
            "cashUsdM": cash_m,
            "netDebtUsdM": net_debt_m,
            "ebitdaTtmUsdM": ebitda_ttm_m,
            "netDebtToEbitda": net_debt_ebitda,
            "netDebtStatus": nd_status,
            "interestCoverage": interest_cov,
            "ownership": {
                "institutionalPct": inst_pct,
                "insiderPct": insider_pct,
                "topInstitutions": top_holders,
            },
        },
        "chapter6": valuation,
        "chapter7": {
            "scorecard": scorecard,
            "actionZone": action_zone,
        },
        "facts": facts,
    }
    return sanitize_json(payload)


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch SEC EDGAR (edgartools) + Market Data JSON for Long-Form Stock Analysis")
    parser.add_argument("ticker", help="Stock Ticker (e.g. MA, MSFT, NVDA, ASML, RMS.PA)")
    parser.add_argument("--out", help="Output JSON path (default: out/longform/<TICKER>/fundamentals.json)")
    parser.add_argument("--app-export", help="Optional path to exported App Fundamentaldaten JSON (EU/segment hybrid fallback)")
    args = parser.parse_args()

    load_env_local(ROOT)
    ticker = args.ticker.strip().upper()
    out_path = Path(args.out) if args.out else (ROOT / "out" / "longform" / ticker / "fundamentals.json")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    app_export = Path(args.app_export) if args.app_export else None

    payload = build_fundamentals_json(ticker, app_export_path=app_export)
    out_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[edgartools] Saved {ticker} fundamentals ({len(payload['facts'])} verified facts) -> {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
