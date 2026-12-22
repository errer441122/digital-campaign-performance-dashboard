"""The rule on small cases, the headline recomputed another way, and the sentences of the page."""

from __future__ import annotations

import csv
import json
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

import crm_slowing as sl  # noqa: E402

TODAY = 1000
METRICS = json.loads(sl.METRICS_PATH.read_text(encoding="utf-8"))


def customer(*orders: tuple[int, float]) -> sl.Spend:
    """(days ago, value) pairs."""
    total, running = [0.0], 0.0
    for _, value in sorted(orders, reverse=True):
        running += value
        total.append(running)
    return sorted(TODAY - ago for ago, _ in orders), total


def test_half_as_much_is_slowing_and_one_big_order_is_not_the_normal() -> None:
    past = [(100, 100), (190, 100), (280, 100), (370, 100), (460, 100)]
    assert sl.judge(customer(*past, (5, 50)), TODAY)["slowing"]
    assert not sl.judge(customer(*past, (5, 70)), TODAY)["slowing"]
    one_big = sl.judge(customer(*past, (200, 9000), (5, 100)), TODAY)
    assert one_big["normal"] == 100 and not one_big["slowing"]


def test_a_new_customer_is_not_judged() -> None:
    assert sl.judge(customer((80, 100), (200, 500)), TODAY)["normal"] is None


def test_each_list_calls_nobody_twice_in_90_days() -> None:
    # 60 customers who all stopped before the first list: 50 calls, then the other 10, then the first 50 again.
    start = sl.FIRST_LIST.toordinal()
    spend = {f"c{i}": ([start - 460 + 90 * q for q in range(5)] + [start + 400], [0.0, *[100.0 * (q + 1) for q in range(6)]]) for i in range(60)}
    assert sl.replay(spend, calls=50, rounds=3)["lists"]["silent_biggest"]["calls"] == 60


def test_who_the_lost_money_comes_from_recomputed_from_the_file() -> None:
    before, after, recent = defaultdict(float), defaultdict(float), set()
    with (ROOT / "data/online_retail_orders.csv").open(encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            day, value = date.fromisoformat(r["order_date"]), float(r["order_value_gbp"])
            if date(2009, 12, 1) <= day <= date(2010, 11, 30):
                before[r["customer_id"]] += value
            elif day <= date(2011, 11, 30):
                after[r["customer_id"]] += value
                if day >= date(2011, 9, 2):  # the last 90 days
                    recent.add(r["customer_id"])
    lost = {c: v - after[c] for c, v in before.items() if after[c] < v}
    still = sum(v for c, v in lost.items() if c in recent)
    assert abs(still / sum(lost.values()) - METRICS["year_on_year"]["share_still_ordering"]) < 1e-4


def test_the_sentences_on_the_page_are_true() -> None:
    page, after = (ROOT / "docs/call.html").read_text(encoding="utf-8"), METRICS["replay"]["next_90_days"]
    still = f"{METRICS['year_on_year']['share_still_ordering']:.0%}"
    assert f"{still} of the money lost was" in page and f"il {still} dei soldi persi era" in page
    assert after["still_slowing"]["no_order"] < after["still_steady"]["no_order"]  # "no more often than the others"
    share = {s["segment"]: s["share"] for s in METRICS["by_segment"]}
    assert share["Champions"] + share["Loyal customers"] > 3 * share["At risk"]
    lists = {k: v["lost"] for k, v in METRICS["replay"]["lists"].items()}
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    assert all(f"{v:,}" in readme for k, v in lists.items() if k != "longest_silence")
    assert max(lists, key=lists.get) == "most_missing" and sorted(lists.values())[-2] == lists["year_on_year"]
    assert 0.3 < METRICS["replay"]["next_90_days"]["slowing"]["back"] < 0.37  # "one in three"
    assert len(METRICS["replay"]["lists"]["most_missing"]["by_month"]) == 7
    for test in METRICS["other_tests"].values():
        assert max(test, key=test.get) == "most_missing"
    other = {(x["low"], x["period"]): x for x in METRICS["other_rules"]}
    assert other[50, 90]["year_on_year"] > other[50, 90]["most_missing"]  # "ahead if the limit is half"
    assert other[67, 60]["most_missing"] < other[67, 60]["silent_biggest"]  # "with 60 days the list did worse"


def test_the_call_page_is_the_generated_one() -> None:
    import build_web_dashboard as web

    page = (ROOT / "docs/call.html").read_text(encoding="utf-8")
    assert "/*REPORT_CSS*/" not in page and web.CSS in page
