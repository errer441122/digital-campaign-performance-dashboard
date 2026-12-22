"""The Excel workbook: no live formula from a text cell, and the numbers of the report."""

from __future__ import annotations

import json
import sys
from pathlib import Path

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

import build_dashboard  # noqa: E402


def test_formula_injection_is_neutralized() -> None:
    n = build_dashboard.neutralize_spreadsheet_formula
    assert n("=cmd|' /c calc'!A1") == "'=cmd|' /c calc'!A1"
    assert n("+1+1") == "'+1+1"
    assert n("-2+3") == "'-2+3"
    assert n("@SUM(A1)") == "'@SUM(A1)"
    # benign content is left untouched
    assert n("/promo") == "/promo"
    assert n("Keep budget stable") == "Keep budget stable"


def test_the_workbook_in_the_repo_has_the_numbers_of_the_report() -> None:
    crm = json.loads((ROOT / "analysis/crm_retention_metrics.json").read_text(encoding="utf-8"))
    ws = load_workbook(build_dashboard.WORKBOOK_PATH)["RFM segments"]
    rows = {r[0]: r[1:4] for r in ws.iter_rows(min_row=2, values_only=True)}
    assert rows == {s["segment"]: (s["customers"], s["customer_share"], s["revenue_gbp"]) for s in crm["rfm"]["segments"]}
