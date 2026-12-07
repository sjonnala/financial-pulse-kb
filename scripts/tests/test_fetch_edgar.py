"""Offline tests for scripts/fetch_edgar.py. No network: run with
python -m unittest discover -s scripts/tests -v
"""

from __future__ import annotations

import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

import fetch_edgar as fe  # noqa: E402

FIXTURES = Path(__file__).resolve().parent / "fixtures"
DOSSIERS = ROOT / "src" / "data" / "dossiers"


def load(name: str) -> dict:
    return json.loads((FIXTURES / name).read_text())


def entry(start, end, val, accn="0000000000-26-000001", form="10-K", filed="2026-01-01"):
    e = {"end": end, "val": val, "accn": accn, "form": form, "filed": filed}
    if start:
        e["start"] = start
    return e


def facts_with(concepts: dict) -> dict:
    return {"cik": 1, "entityName": "TEST", "facts": {"us-gaap": {k: {"units": v} for k, v in concepts.items()}}}


class UserAgentTest(unittest.TestCase):
    def test_requires_contact_email(self):
        with self.assertRaises(fe.EdgarError):
            fe.user_agent({})
        with self.assertRaises(fe.EdgarError):
            fe.user_agent({"SEC_USER_AGENT": "no contact here"})

    def test_reads_environment_value(self):
        ua = fe.user_agent({"SEC_USER_AGENT": " research-client (ops@example.com) "})
        self.assertEqual(ua, "research-client (ops@example.com)")
        self.assertEqual(fe.request_headers(ua)["User-Agent"], ua)

    def test_script_ships_no_contact_of_its_own(self):
        source = (ROOT / "scripts" / "fetch_edgar.py").read_text()
        emails = {w.strip('"\'(),.') for w in source.split() if "@" in w and "." in w}
        self.assertTrue(all(e.endswith("@example.com") or e.startswith("@") for e in emails), emails)


class ResolutionTest(unittest.TestCase):
    def test_pad_cik(self):
        self.assertEqual(fe.pad_cik(789019), "0000789019")
        self.assertEqual(fe.pad_cik("CIK0000018230"), "0000018230")
        with self.assertRaises(fe.EdgarError):
            fe.pad_cik("abc")

    def test_known_and_mapped_tickers(self):
        self.assertEqual(fe.resolve_cik("msft"), "0000789019")
        self.assertEqual(fe.resolve_cik("CAT"), "0000018230")
        mapping = {"0": {"cik_str": 320193, "ticker": "AAPL", "title": "Apple Inc."}}
        self.assertEqual(fe.resolve_cik("aapl", ticker_map=mapping), "0000320193")
        with self.assertRaises(fe.EdgarError):
            fe.resolve_cik("ZZZZ", ticker_map=mapping)
        with self.assertRaises(fe.EdgarError):
            fe.resolve_cik("ZZZZ")  # unknown ticker and no UA for a lookup


class PeriodTest(unittest.TestCase):
    def test_period_kind(self):
        self.assertEqual(fe.period_kind(entry("2025-07-01", "2026-06-30", 1)), "annual")
        self.assertEqual(fe.period_kind(entry("2026-07-01", "2026-09-30", 1)), "quarter")
        self.assertEqual(fe.period_kind(entry("2026-01-01", "2026-09-30", 1)), "ytd")
        self.assertEqual(fe.period_kind(entry(None, "2026-09-30", 1)), "instant")
        self.assertIsNone(fe.period_kind(entry("2026-01-01", "2026-02-15", 1)))

    def test_fiscal_label_uses_period_end_not_fy_field(self):
        self.assertEqual(fe.fiscal_label("2026-06-30", 6), "FY2026")
        self.assertEqual(fe.fiscal_label("2026-09-30", 6), "FY2027")
        self.assertEqual(fe.fiscal_label("2025-12-31", 12), "FY2025")


class NormalizeTest(unittest.TestCase):
    def test_restatement_latest_filing_wins(self):
        f = facts_with({"Revenues": {"USD": [
            entry("2025-01-01", "2025-12-31", 100, filed="2026-02-01"),
            entry("2025-01-01", "2025-12-31", 104, accn="0000000000-27-000001", filed="2027-02-01"),
        ]}})
        out = fe.normalize_companyfacts(f, "TST", 12)
        self.assertEqual(out["annual"]["FY2025"]["metrics"]["revenue"]["val"], 104)

    def test_concept_fallback_and_priority(self):
        f = facts_with({
            "RevenueFromContractWithCustomerExcludingAssessedTax": {"USD": [entry("2025-01-01", "2025-12-31", 50)]},
            "Revenues": {"USD": [entry("2025-01-01", "2025-12-31", 55), entry("2024-01-01", "2024-12-31", 40)]},
        })
        annual = fe.normalize_companyfacts(f, "TST", 12)["annual"]
        self.assertEqual(annual["FY2025"]["metrics"]["revenue"]["val"], 50)  # preferred concept wins
        self.assertEqual(annual["FY2024"]["metrics"]["revenue"]["concept"], "Revenues")  # fallback fills the gap

    def test_annual_values_only_from_annual_reports(self):
        f = facts_with({"Revenues": {"USD": [entry("2025-01-01", "2025-12-31", 99, form="8-K", filed="2027-01-01")]}})
        self.assertEqual(fe.normalize_companyfacts(f, "TST", 12)["annual"], {})

    def test_msft_fixture(self):
        out = fe.normalize_companyfacts(load("msft_companyfacts_excerpt.json"), "MSFT", 6)
        self.assertEqual(list(out["annual"]), ["FY2022", "FY2023", "FY2024", "FY2025", "FY2026"])
        fy26 = out["annual"]["FY2026"]
        self.assertEqual(fy26["metrics"]["revenue"]["val"], 331_839_000_000)
        self.assertEqual(fy26["metrics"]["revenue"]["accn"], "0001193125-26-323660")
        # The 8-K recast of FY2024 revenue is ignored; the latest 10-K wins.
        self.assertEqual(out["annual"]["FY2024"]["metrics"]["revenue"]["form"], "10-K")
        self.assertAlmostEqual(fy26["derived"]["freeCashFlow"]["val"], 66_987_000_000)
        self.assertAlmostEqual(fy26["derived"]["fcfMarginPct"]["val"], 20.1866, places=3)
        q = out["quarterly"]["2026-07-01..2026-09-30"]["metrics"]
        self.assertEqual(q["revenue"]["val"], 92_279_000_000)
        # F-103: capex including finance leases, from the lease note's right-of-use line.
        self.assertEqual(fy26["metrics"]["financeLeaseAssetsObtained"]["val"], 24_608_000_000)
        self.assertEqual(fy26["derived"]["capexInclFinanceLeases"]["val"], 140_556_000_000)
        self.assertAlmostEqual(fy26["derived"]["capexInclFinanceLeasesPctRevenue"]["val"], 42.357, places=2)
        q1 = out["quarterly"]["2026-07-01..2026-09-30"]["derived"]
        self.assertEqual(q1["capexInclFinanceLeases"]["val"], 44_559_000_000)
        self.assertEqual(out["instants"]["2026-06-30"]["metrics"]["remainingPerformanceObligation"]["val"], 684_000_000_000)

    def test_cat_fixture_derives_gross_profit_and_skips_ytd(self):
        out = fe.normalize_companyfacts(load("cat_companyfacts_excerpt.json"), "CAT", 12)
        fy25 = out["annual"]["FY2025"]
        self.assertEqual(fy25["metrics"]["netIncome"]["concept"], "ProfitLoss")
        self.assertEqual(fy25["derived"]["grossProfit"]["val"], 22_837_000_000)
        self.assertEqual(fy25["derived"]["grossProfit"]["tag"], "[Calc]")
        self.assertNotIn("2026-01-01..2026-09-30", out["quarterly"])
        self.assertEqual(out["annual"]["FY2021"]["metrics"]["revenue"]["accn"], "0000018230-24-000009")

    def test_limits_years_and_quarters(self):
        out = fe.normalize_companyfacts(load("msft_companyfacts_excerpt.json"), "MSFT", 6, years=2, quarters=1)
        self.assertEqual(list(out["annual"]), ["FY2025", "FY2026"])
        self.assertEqual(list(out["quarterly"]), ["2026-07-01..2026-09-30"])


class DerivedTest(unittest.TestCase):
    def test_derive_skips_missing_inputs(self):
        self.assertEqual(fe.derive({}), {})
        self.assertNotIn("capexInclFinanceLeases", fe.derive({"capex": {"val": 10}}))
        d = fe.derive({"revenue": {"val": 200}, "operatingIncome": {"val": 50}})
        self.assertEqual(d["operatingMarginPct"]["val"], 25.0)
        self.assertNotIn("freeCashFlow", d)

    def test_working_capital_days_matches_cat_fy2025(self):
        days = fe.working_capital_days(
            {"accountsReceivable": 10920, "inventory": 18135, "accountsPayable": 8968}, 67589, 44752
        )
        self.assertEqual(days, {"dso": 59.0, "dio": 147.9, "dpo": 73.1, "cashConversionCycle": 133.8})


class FilingsTest(unittest.TestCase):
    def test_latest_filings(self):
        rows = fe.latest_filings(load("submissions_shape.json"), "0000789019")
        self.assertEqual([r["form"] for r in rows], ["10-K", "10-Q"])
        self.assertEqual(rows[1]["accessionNumber"], "0001193125-26-436133")
        self.assertTrue(rows[1]["url"].startswith("https://www.sec.gov/Archives/edgar/data/789019/000119312526436133/"))


class VerifyDossierTest(unittest.TestCase):
    def check(self, ticker: str, fixture: str, fy_month: int):
        path = DOSSIERS / f"{ticker.lower()}.json"
        if not path.exists():
            self.skipTest(f"{path.name} not present")
        normalized = fe.normalize_companyfacts(load(fixture), ticker, fy_month)
        dossier = json.loads(path.read_text())
        rows = [r for r in dossier["snapshot"]["annual"]["rows"] if r.get("edgarMetric")]
        self.assertGreater(len(rows), 3)
        self.assertEqual(fe.verify_dossier(dossier, normalized), [])

    def test_msft_dossier_matches_sec_values(self):
        self.check("MSFT", "msft_companyfacts_excerpt.json", 6)

    def test_cat_dossier_matches_sec_values(self):
        self.check("CAT", "cat_companyfacts_excerpt.json", 12)

    def test_detects_a_mismatch(self):
        normalized = fe.normalize_companyfacts(load("msft_companyfacts_excerpt.json"), "MSFT", 6)
        dossier = {"snapshot": {"annual": {"periods": ["FY2026"], "rows": [
            {"metric": "Revenue", "unit": "usd_m", "values": [331000], "edgarMetric": "revenue"},
            {"metric": "Bogus", "unit": "usd_m", "values": [1], "edgarMetric": "notAMetric"},
        ]}}}
        problems = fe.verify_dossier(dossier, normalized)
        self.assertEqual(len(problems), 2)
        self.assertIn("331000", problems[0])


class CliTest(unittest.TestCase):
    def run_cli(self, *args: str) -> tuple[int, str, str]:
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = fe.run(list(args))
        return code, out.getvalue(), err.getvalue()

    def test_dry_run_makes_no_request_and_needs_no_agent(self):
        code, out, _ = self.run_cli("MSFT", "CAT", "--dry-run")
        self.assertEqual(code, 0)
        self.assertIn("companyfacts/CIK0000789019.json", out)
        self.assertIn("submissions/CIK0000018230.json", out)

    def test_live_run_refuses_without_user_agent(self):
        import os
        saved = os.environ.pop("SEC_USER_AGENT", None)
        try:
            code, _, err = self.run_cli("MSFT")
        finally:
            if saved is not None:
                os.environ["SEC_USER_AGENT"] = saved
        self.assertEqual(code, 2)
        self.assertIn("SEC_USER_AGENT", err)

    def test_offline_file_writes_normalized_json(self):
        with tempfile.TemporaryDirectory() as tmp:
            code, out, _ = self.run_cli(
                "MSFT", "--companyfacts-file", str(FIXTURES / "msft_companyfacts_excerpt.json"),
                "--submissions-file", str(FIXTURES / "submissions_shape.json"), "--out", tmp,
            )
            self.assertEqual(code, 0, out)
            data = json.loads((Path(tmp) / "msft.json").read_text())
            self.assertEqual(data["schema"], fe.SCHEMA)
            self.assertEqual(data["cik"], "0000789019")
            self.assertEqual(data["latestFilings"][0]["form"], "10-K")


if __name__ == "__main__":
    unittest.main()
