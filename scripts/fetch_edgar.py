#!/usr/bin/env python3
"""Reproducible SEC EDGAR pull for Financial Pulse KB.

Fetches a company's filing index (``data.sec.gov/submissions``) and XBRL company
facts (``data.sec.gov/api/xbrl/companyfacts``), then normalizes the annual,
quarterly and point-in-time 3-statement metrics the dossiers use into one JSON
file per ticker. Standard library only: no API key and no third-party packages.

SEC fair-access rules require a descriptive User-Agent that includes a contact
email. Set it in the environment before a live run, for example::

    export SEC_USER_AGENT="financial-pulse-kb research (you@example.com)"
    python scripts/fetch_edgar.py MSFT CAT --out data/edgar

Offline and test use (no network)::

    python scripts/fetch_edgar.py MSFT --dry-run
    python scripts/fetch_edgar.py MSFT --companyfacts-file facts.json --out /tmp/edgar
    python scripts/fetch_edgar.py MSFT --companyfacts-file facts.json \
        --verify-dossier src/data/dossiers/msft.json

``--verify-dossier`` compares every snapshot row in a dossier that names an
``edgarMetric`` against the normalized SEC values and exits non-zero on any
mismatch, so a ``[V]`` figure can be re-checked against EDGAR at any time.
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
import sys
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Iterable

SCHEMA = "financial-pulse-kb/edgar-normalized@1"
SUBMISSIONS_URL = "https://data.sec.gov/submissions/CIK{cik}.json"
COMPANYFACTS_URL = "https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json"
TICKER_MAP_URL = "https://www.sec.gov/files/company_tickers.json"
ARCHIVE_URL = "https://www.sec.gov/Archives/edgar/data/{cik_int}/{accn_nodash}/{doc}"

# Known anchors, so the two MVP tickers resolve without a lookup request.
KNOWN_CIKS = {"MSFT": "0000789019", "CAT": "0000018230"}

# SEC asks for no more than 10 requests per second; stay well under it.
REQUEST_INTERVAL_S = 0.2
MAX_ATTEMPTS = 3

ANNUAL_FORMS = {"10-K", "10-K/A", "20-F", "40-F"}
QUARTERLY_FORMS = {"10-Q", "10-Q/A"}


@dataclass(frozen=True)
class Metric:
    key: str
    concepts: tuple[str, ...]
    kind: str  # "duration" or "instant"
    unit: str = "USD"
    label: str = ""


# Ordered concept fallbacks: the first concept with a value for a period wins.
METRICS: tuple[Metric, ...] = (
    Metric("revenue", ("RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet"), "duration", label="Revenue"),
    Metric("costOfRevenue", ("CostOfRevenue", "CostOfGoodsAndServicesSold"), "duration", label="Cost of revenue"),
    Metric("grossProfit", ("GrossProfit",), "duration", label="Gross profit"),
    Metric("researchAndDevelopment", ("ResearchAndDevelopmentExpense",), "duration", label="Research and development"),
    Metric("sellingGeneralAdmin", ("SellingGeneralAndAdministrativeExpense",), "duration", label="SG&A"),
    Metric("operatingIncome", ("OperatingIncomeLoss",), "duration", label="Operating income"),
    Metric("netIncome", ("NetIncomeLoss", "ProfitLoss"), "duration", label="Net income"),
    Metric("profitIncludingNoncontrolling", ("ProfitLoss",), "duration", label="Profit incl. noncontrolling interests"),
    Metric("epsDiluted", ("EarningsPerShareDiluted",), "duration", unit="USD/shares", label="Diluted EPS"),
    Metric("dilutedShares", ("WeightedAverageNumberOfDilutedSharesOutstanding",), "duration", unit="shares", label="Diluted shares"),
    Metric("operatingCashFlow", ("NetCashProvidedByUsedInOperatingActivities",), "duration", label="Cash from operations"),
    Metric("capex", ("PaymentsToAcquirePropertyPlantAndEquipment",), "duration", label="Additions to property and equipment"),
    Metric(
        "financeLeaseAssetsObtained",
        ("RightOfUseAssetObtainedInExchangeForFinanceLeaseLiability",),
        "duration",
        label="Right-of-use assets obtained for finance leases",
    ),
    Metric("stockBasedComp", ("ShareBasedCompensation",), "duration", label="Stock-based compensation"),
    Metric("buybacks", ("PaymentsForRepurchaseOfCommonStock",), "duration", label="Common stock repurchased"),
    Metric("dividendsPaid", ("PaymentsOfDividendsCommonStock", "PaymentsOfDividends"), "duration", label="Dividends paid"),
    Metric("cashAndShortTermInvestments", ("CashCashEquivalentsAndShortTermInvestments", "CashAndCashEquivalentsAtCarryingValue"), "instant", label="Cash and short-term investments"),
    Metric("accountsReceivable", ("AccountsReceivableNetCurrent",), "instant", label="Accounts receivable"),
    Metric("inventory", ("InventoryNet",), "instant", label="Inventory"),
    Metric("accountsPayable", ("AccountsPayableCurrent",), "instant", label="Accounts payable"),
    Metric("totalAssets", ("Assets",), "instant", label="Total assets"),
    Metric("unearnedRevenueCurrent", ("ContractWithCustomerLiabilityCurrent",), "instant", label="Unearned revenue, current"),
    Metric("unearnedRevenueNoncurrent", ("ContractWithCustomerLiabilityNoncurrent",), "instant", label="Unearned revenue, long-term"),
    Metric("remainingPerformanceObligation", ("RevenueRemainingPerformanceObligation",), "instant", label="Remaining performance obligation"),
    Metric("longTermDebtNoncurrent", ("LongTermDebtNoncurrent",), "instant", label="Long-term debt"),
    Metric("stockholdersEquity", ("StockholdersEquity",), "instant", label="Stockholders' equity"),
)
METRIC_KEYS = {m.key for m in METRICS}


class EdgarError(RuntimeError):
    pass


# --------------------------------------------------------------------------- HTTP


def user_agent(env: dict[str, str] | None = None) -> str:
    """Return the SEC_USER_AGENT value, refusing to run a live request without one.

    The script never ships a contact of its own: whoever runs it supplies theirs.
    """
    env = os.environ if env is None else env
    ua = (env.get("SEC_USER_AGENT") or "").strip()
    if not ua or "@" not in ua:
        raise EdgarError(
            "Set SEC_USER_AGENT to a descriptive client name with a contact email, "
            'for example: export SEC_USER_AGENT="financial-pulse-kb research (you@example.com)". '
            "SEC rejects requests without one."
        )
    return ua


def request_headers(ua: str) -> dict[str, str]:
    return {"User-Agent": ua, "Accept-Encoding": "gzip, deflate", "Accept": "application/json"}


_last_request = 0.0


def http_get_json(url: str, ua: str) -> Any:
    global _last_request
    for attempt in range(1, MAX_ATTEMPTS + 1):
        wait = REQUEST_INTERVAL_S - (time.monotonic() - _last_request)
        if wait > 0:
            time.sleep(wait)
        _last_request = time.monotonic()
        req = urllib.request.Request(url, headers=request_headers(ua))
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                raw = resp.read()
                if resp.headers.get("Content-Encoding") == "gzip":
                    raw = gzip.decompress(raw)
                return json.loads(raw.decode("utf-8"))
        except urllib.error.HTTPError as err:
            if err.code in (429, 500, 502, 503, 504) and attempt < MAX_ATTEMPTS:
                time.sleep(2**attempt)
                continue
            raise EdgarError(f"GET {url} failed with HTTP {err.code}") from err
        except urllib.error.URLError as err:
            if attempt < MAX_ATTEMPTS:
                time.sleep(2**attempt)
                continue
            raise EdgarError(f"GET {url} failed: {err.reason}") from err
    raise EdgarError(f"GET {url} failed after {MAX_ATTEMPTS} attempts")


# ------------------------------------------------------------------- resolution


def pad_cik(cik: str | int) -> str:
    digits = str(cik).strip().lstrip("CIK").lstrip("0") or "0"
    if not digits.isdigit():
        raise EdgarError(f"Not a CIK: {cik!r}")
    return digits.zfill(10)


def resolve_cik(ticker: str, ua: str | None = None, ticker_map: dict | None = None) -> str:
    t = ticker.upper()
    if t in KNOWN_CIKS:
        return KNOWN_CIKS[t]
    if ticker_map is None:
        if ua is None:
            raise EdgarError(f"{t} is not a known ticker; a live lookup needs SEC_USER_AGENT")
        ticker_map = http_get_json(TICKER_MAP_URL, ua)
    for row in ticker_map.values():
        if str(row.get("ticker", "")).upper() == t:
            return pad_cik(row["cik_str"])
    raise EdgarError(f"Ticker {t} not found in the SEC ticker map")


# ---------------------------------------------------------------- normalization


def _days(start: str, end: str) -> int:
    return (date.fromisoformat(end) - date.fromisoformat(start)).days


def period_kind(entry: dict) -> str | None:
    """Classify a fact as 'annual', 'quarter', 'ytd' or 'instant'."""
    if "start" not in entry or not entry.get("start"):
        return "instant"
    d = _days(entry["start"], entry["end"])
    if 350 <= d <= 380:
        return "annual"
    if 80 <= d <= 100:
        return "quarter"
    if 170 <= d <= 280:
        return "ytd"
    return None


def fiscal_label(end: str, fiscal_year_end_month: int) -> str:
    """FY label from the period end date: a June 30 year end in 2026 is FY2026."""
    e = date.fromisoformat(end)
    year = e.year if e.month <= fiscal_year_end_month else e.year + 1
    return f"FY{year}"


def _pick_latest(entries: Iterable[dict]) -> dict:
    # Latest filing wins, so restated values replace originals.
    return max(entries, key=lambda e: (e.get("filed", ""), e.get("accn", "")))


def concept_series(facts: dict, concept: str, unit: str) -> list[dict]:
    node = facts.get("facts", {}).get("us-gaap", {}).get(concept)
    if not node:
        return []
    return list(node.get("units", {}).get(unit, []))


def normalize_metric(facts: dict, metric: Metric) -> dict[str, dict[str, dict]]:
    """Return {'annual'|'quarter'|'ytd'|'instant': {period_key: point}} for one metric."""
    out: dict[str, dict[str, dict]] = {"annual": {}, "quarter": {}, "ytd": {}, "instant": {}}
    for concept in metric.concepts:
        grouped: dict[tuple[str, str], list[dict]] = {}
        for e in concept_series(facts, concept, metric.unit):
            kind = period_kind(e)
            if kind is None:
                continue
            if metric.kind == "instant" and kind != "instant":
                continue
            if metric.kind == "duration" and kind == "instant":
                continue
            form = e.get("form", "")
            if kind == "annual" and form not in ANNUAL_FORMS:
                continue
            if kind in ("quarter", "ytd") and form not in QUARTERLY_FORMS | ANNUAL_FORMS:
                continue
            key = (e.get("start", ""), e["end"])
            grouped.setdefault((kind, f"{key[0]}..{key[1]}" if key[0] else key[1]), []).append(e)
        for (kind, pkey), entries in grouped.items():
            if pkey in out[kind]:
                continue  # an earlier (preferred) concept already covers this period
            best = _pick_latest(entries)
            out[kind][pkey] = {
                "start": best.get("start"),
                "end": best["end"],
                "val": best["val"],
                "concept": concept,
                "accn": best.get("accn"),
                "form": best.get("form"),
                "filed": best.get("filed"),
            }
    return out


def normalize_companyfacts(
    facts: dict,
    ticker: str,
    fiscal_year_end_month: int,
    years: int = 5,
    quarters: int = 4,
) -> dict:
    """Normalize company facts into annual, quarterly and instant tables plus derived ratios."""
    annual: dict[str, dict] = {}
    quarterly: dict[str, dict] = {}
    instants: dict[str, dict] = {}

    for metric in METRICS:
        series = normalize_metric(facts, metric)
        for point in series["annual"].values():
            label = fiscal_label(point["end"], fiscal_year_end_month)
            annual.setdefault(label, {"periodStart": point["start"], "periodEnd": point["end"], "metrics": {}})
            annual[label]["metrics"][metric.key] = point
        for point in series["quarter"].values():
            label = f"{point['start']}..{point['end']}"
            quarterly.setdefault(label, {"periodStart": point["start"], "periodEnd": point["end"], "metrics": {}})
            quarterly[label]["metrics"][metric.key] = point
        for point in series["instant"].values():
            instants.setdefault(point["end"], {"date": point["end"], "metrics": {}})
            instants[point["end"]]["metrics"][metric.key] = point

    annual_keys = sorted(annual, key=lambda k: annual[k]["periodEnd"])[-years:]
    quarter_keys = sorted(quarterly, key=lambda k: quarterly[k]["periodEnd"])[-quarters:]
    instant_keys = sorted(instants)[-(years + quarters):]

    annual_out = {k: annual[k] for k in annual_keys}
    for row in annual_out.values():
        row["derived"] = derive(row["metrics"])
    quarterly_out = {k: quarterly[k] for k in quarter_keys}
    for row in quarterly_out.values():
        row["derived"] = derive(row["metrics"])

    return {
        "schema": SCHEMA,
        "ticker": ticker.upper(),
        "cik": facts.get("cik") and pad_cik(facts["cik"]),
        "entityName": facts.get("entityName"),
        "annual": annual_out,
        "quarterly": quarterly_out,
        "instants": {k: instants[k] for k in instant_keys},
    }


def _v(metrics: dict, key: str) -> float | None:
    p = metrics.get(key)
    return None if p is None else float(p["val"])


def derive(metrics: dict) -> dict[str, dict]:
    """[Calc] ratios with their formulas, computed only when every input is present."""
    out: dict[str, dict] = {}

    def put(key: str, formula: str, value: float | None) -> None:
        if value is not None:
            out[key] = {"val": round(value, 4), "formula": formula, "tag": "[Calc]"}

    rev = _v(metrics, "revenue")
    gp = _v(metrics, "grossProfit")
    cor = _v(metrics, "costOfRevenue")
    if gp is None and rev is not None and cor is not None:
        gp = rev - cor
        put("grossProfit", "revenue - costOfRevenue", gp)
    oi = _v(metrics, "operatingIncome")
    cfo = _v(metrics, "operatingCashFlow")
    capex = _v(metrics, "capex")
    ni = _v(metrics, "netIncome")
    if rev:
        put("grossMarginPct", "grossProfit / revenue * 100", gp / rev * 100 if gp is not None else None)
        put("operatingMarginPct", "operatingIncome / revenue * 100", oi / rev * 100 if oi is not None else None)
        put("capexPctRevenue", "capex / revenue * 100", capex / rev * 100 if capex is not None else None)
    if cfo is not None and capex is not None:
        fcf = cfo - capex
        put("freeCashFlow", "operatingCashFlow - capex", fcf)
        if rev:
            put("fcfMarginPct", "freeCashFlow / revenue * 100", fcf / rev * 100)
        if ni:
            put("fcfToNetIncomePct", "freeCashFlow / netIncome * 100", fcf / ni * 100)
    # Cash capex misses data centers taken on finance leases; adding the lease note's
    # right-of-use assets gives the all-in infrastructure spend.
    fl = _v(metrics, "financeLeaseAssetsObtained")
    if capex is not None and fl is not None:
        put("capexInclFinanceLeases", "capex + financeLeaseAssetsObtained", capex + fl)
        if rev:
            put("capexInclFinanceLeasesPctRevenue", "(capex + financeLeaseAssetsObtained) / revenue * 100", (capex + fl) / rev * 100)
    return out


def working_capital_days(balances: dict, revenue: float, cost: float, days_in_period: int = 365) -> dict[str, float]:
    """[Calc] DSO, DIO, DPO and cash conversion cycle from period-end balances."""
    out: dict[str, float] = {}
    if balances.get("accountsReceivable") is not None and revenue:
        out["dso"] = round(balances["accountsReceivable"] / revenue * days_in_period, 1)
    if balances.get("inventory") is not None and cost:
        out["dio"] = round(balances["inventory"] / cost * days_in_period, 1)
    if balances.get("accountsPayable") is not None and cost:
        out["dpo"] = round(balances["accountsPayable"] / cost * days_in_period, 1)
    if {"dso", "dio", "dpo"} <= out.keys():
        out["cashConversionCycle"] = round(out["dso"] + out["dio"] - out["dpo"], 1)
    return out


def latest_filings(submissions: dict, cik: str, forms: Iterable[str] = ("10-K", "10-Q")) -> list[dict]:
    """Most recent filing of each form from the submissions index, with its archive URL."""
    recent = submissions.get("filings", {}).get("recent", {})
    rows = zip(
        recent.get("form", []),
        recent.get("filingDate", []),
        recent.get("reportDate", []),
        recent.get("accessionNumber", []),
        recent.get("primaryDocument", []),
    )
    seen: dict[str, dict] = {}
    for form, filed, report, accn, doc in rows:
        if form in forms and form not in seen:
            seen[form] = {
                "form": form,
                "filed": filed,
                "reportDate": report,
                "accessionNumber": accn,
                "url": ARCHIVE_URL.format(cik_int=int(cik), accn_nodash=accn.replace("-", ""), doc=doc),
            }
    return [seen[f] for f in forms if f in seen]


# ------------------------------------------------------------------ verification


def verify_dossier(dossier: dict, normalized: dict) -> list[str]:
    """Compare a dossier's annual snapshot rows that name an edgarMetric with normalized EDGAR values.

    Dossier values are in USD millions (or per-share / millions of shares) and the
    check allows rounding to the displayed precision.
    """
    problems: list[str] = []
    snap = dossier.get("snapshot", {}).get("annual", {})
    periods: list[str] = snap.get("periods", [])
    for row in snap.get("rows", []):
        key = row.get("edgarMetric")
        if not key:
            continue
        if key not in METRIC_KEYS:
            problems.append(f"{row['metric']}: unknown edgarMetric {key!r}")
            continue
        for label, mine in zip(periods, row["values"]):
            if mine is None:
                continue
            point = normalized["annual"].get(label, {}).get("metrics", {}).get(key)
            if point is None:
                problems.append(f"{row['metric']} {label}: no SEC value to compare")
                continue
            sec = float(point["val"])
            unit = row.get("unit")
            scaled = sec / 1e6 if unit in ("usd_m", "shares_m") else sec
            tolerance = 0.5 if unit in ("usd_m", "shares_m") else 0.005
            if abs(scaled - float(mine)) > tolerance:
                problems.append(f"{row['metric']} {label}: dossier {mine} vs SEC {scaled:g} ({point['accn']})")
    return problems


# ----------------------------------------------------------------------- CLI


FISCAL_YEAR_END_MONTH = {"MSFT": 6, "CAT": 12}


def run(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("tickers", nargs="+", help="Ticker symbols, for example MSFT CAT")
    parser.add_argument("--out", type=Path, help="Directory for <ticker>.json output (default: print to stdout)")
    parser.add_argument("--years", type=int, default=5)
    parser.add_argument("--quarters", type=int, default=4)
    parser.add_argument("--fy-end-month", type=int, help="Fiscal year-end month for tickers not in the built-in map")
    parser.add_argument("--dry-run", action="store_true", help="Print the requests a live run would make; no network")
    parser.add_argument("--companyfacts-file", type=Path, help="Normalize a saved companyfacts JSON instead of fetching")
    parser.add_argument("--submissions-file", type=Path, help="Saved submissions JSON (optional, with --companyfacts-file)")
    parser.add_argument("--verify-dossier", type=Path, help="Check a dossier's snapshot against the normalized values")
    args = parser.parse_args(argv)

    offline = args.companyfacts_file is not None
    if offline and len(args.tickers) != 1:
        parser.error("--companyfacts-file takes exactly one ticker")

    ua = None
    if not offline and not args.dry_run:
        try:
            ua = user_agent()
        except EdgarError as err:
            print(f"error: {err}", file=sys.stderr)
            return 2

    status = 0
    for ticker in args.tickers:
        t = ticker.upper()
        fy_month = args.fy_end_month or FISCAL_YEAR_END_MONTH.get(t, 12)
        try:
            if args.dry_run:
                cik = resolve_cik(t, ticker_map={}) if t in KNOWN_CIKS else None
                shown = cik or "<looked up from company_tickers.json>"
                print(f"{t}: GET {SUBMISSIONS_URL.format(cik=shown)}")
                print(f"{t}: GET {COMPANYFACTS_URL.format(cik=shown)}")
                print(f"{t}: header User-Agent: $SEC_USER_AGENT (descriptive name plus contact email)")
                continue

            if offline:
                facts = json.loads(args.companyfacts_file.read_text())
                submissions = json.loads(args.submissions_file.read_text()) if args.submissions_file else None
                cik = pad_cik(facts.get("cik") or KNOWN_CIKS.get(t, "0"))
            else:
                cik = resolve_cik(t, ua=ua)
                submissions = http_get_json(SUBMISSIONS_URL.format(cik=cik), ua)
                facts = http_get_json(COMPANYFACTS_URL.format(cik=cik), ua)

            normalized = normalize_companyfacts(facts, t, fy_month, args.years, args.quarters)
            normalized["cik"] = cik
            normalized["fiscalYearEndMonth"] = fy_month
            normalized["fetchedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            normalized["source"] = {
                "companyfacts": COMPANYFACTS_URL.format(cik=cik) if not offline else str(args.companyfacts_file),
                "submissions": SUBMISSIONS_URL.format(cik=cik) if not offline else (str(args.submissions_file) if args.submissions_file else None),
            }
            normalized["latestFilings"] = latest_filings(submissions, cik) if submissions else []

            if args.verify_dossier:
                dossier = json.loads(args.verify_dossier.read_text())
                problems = verify_dossier(dossier, normalized)
                if problems:
                    status = 1
                    print(f"{t}: {len(problems)} snapshot value(s) differ from SEC:", file=sys.stderr)
                    for p in problems:
                        print(f"  - {p}", file=sys.stderr)
                else:
                    print(f"{t}: dossier snapshot matches SEC company facts")

            text = json.dumps(normalized, indent=2, sort_keys=False)
            if args.out:
                args.out.mkdir(parents=True, exist_ok=True)
                (args.out / f"{t.lower()}.json").write_text(text + "\n")
                print(f"{t}: wrote {args.out / (t.lower() + '.json')}")
            elif not args.verify_dossier:
                print(text)
        except EdgarError as err:
            print(f"error: {t}: {err}", file=sys.stderr)
            status = 2
    return status


if __name__ == "__main__":
    sys.exit(run())
