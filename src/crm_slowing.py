"""Customers who are slowing down: who to call this week, and does the list work?

The lifecycle stages look at the date of the last order, the RFM segments also at
everything bought so far, so a customer who still orders, but half as much, looks
healthy in both. The rule here compares each customer with their own past:

    normal quarter = the middle value (median) of the four 90-day periods before the last one
    slowing down   = the last 90 days are below two thirds of it
    not yet late   = no order in those 90 days, but still within double the days that usually pass between two of theirs
    order of calls = the most money missing first, without those who are not yet late

`docs/calls.js` is the same rule for the page, on any company's orders;
`tests/calls.test.mjs` checks that the two agree on the real ones. This file
measures the rule on Online Retail II (UCI, CC BY 4.0) and writes the report
and the figures of the page. Pure standard library.
"""

from __future__ import annotations

import json
import statistics
from bisect import bisect_right
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

from crm_lifecycle import stage_for
from crm_retention import AUTOMATION, read_orders, reference_date, rfm

ROOT = Path(__file__).resolve().parents[1]
REPORT_PATH = ROOT / "analysis" / "crm_slowing.md"
METRICS_PATH = ROOT / "analysis" / "crm_slowing_metrics.json"
PAGE_DATA_PATH = ROOT / "docs" / "slowing.js"

PERIOD = 90   # days in a "quarter"
LOW = 67      # below this percent of the normal quarter (two thirds) a customer is slowing down
SEASON = 33   # under this percent of it in the same quarter a year ago: maybe it is only their season
ORDERS = 4    # orders on different days before "usually" means something
LATE = 2      # silent for more than this many times the days that usually pass between two orders: late
CALLS = 50    # calls a month in the replay
ROUNDS = 7    # one list every 30 days, each with 90 days after it to see what happened
FIRST_LIST = date(2011, 3, 1)  # the first day that also has the same quarter of the year before

Spend = tuple[list[int], list[float]]  # days with an order, running total


def spend_by_customer(orders: list[dict[str, object]]) -> dict[str, Spend]:
    days: dict[str, dict[int, float]] = defaultdict(lambda: defaultdict(float))
    for o in orders:
        days[o["customer_id"]][o["order_date"].toordinal()] += o["order_value_gbp"]
    out = {}
    for c, d in days.items():
        when, total = sorted(d), [0.0]
        for x in when:
            total.append(total[-1] + d[x])
        out[c] = (when, total)
    return out


def spent(s: Spend, after: int, until: int) -> float:
    return round(s[1][bisect_right(s[0], until)] - s[1][bisect_right(s[0], after)], 2)


def judge(s: Spend, today: int, low: int = LOW, period: int = PERIOD, late: float = LATE) -> dict[str, object]:
    """`normal` is None when the customer is too new: fewer than two full quarters before the last one.

    `usual` is how many days usually pass between two orders, None with too few orders to say.
    """
    first = s[0][0]
    days = s[0][:bisect_right(s[0], today)]
    gaps = [b - a for a, b in zip(days, days[1:])]
    usual, silent = statistics.median(gaps) if len(days) >= ORDERS else None, today - days[-1]
    ends = [today - period * j for j in range(1, 5)]
    past = [spent(s, end - period, end) for end in ends if end - period >= first - 1]
    normal = statistics.median(past) if len(past) >= 2 else None
    now, a_year_ago = spent(s, today - period, today), spent(s, today - 365 - period, today - 365)
    there = normal is not None and first <= today - 365 - period + 1  # already a customer at the start of that quarter
    slowing = normal is not None and now * 100 < normal * low
    return {"normal": normal, "now": now, "slowing": slowing, "usual": usual, "longest": max(gaps, default=0),
            "not_yet": slowing and usual is not None and period <= silent <= usual * late,
            "silent": silent, "year": spent(s, today - 365, today),
            "a_year_ago": a_year_ago, "under_last_year": now * 100 < a_year_ago * low, "season": a_year_ago * 100 < normal * SEASON if there else None}


def year_on_year(spend: dict[str, Spend], today: int) -> dict[str, object]:
    """What existing customers spent less than the year before, and who was still a customer at the end.

    One last order in January does not make someone a customer who "still
    orders" in November: that takes an order in the last 90 days.
    """
    out = {k: {"customers": 0, "gbp": 0.0} for k in
           ("still_ordering", "stopped_during_the_year", "never_ordered_again", "still_ordering_down_over_a_third", "same_or_more")}

    def add(kind: str, gbp: float) -> None:
        out[kind]["customers"] += 1
        out[kind]["gbp"] += gbp

    for s in spend.values():
        before, after = spent(s, today - 730, today - 365), spent(s, today - 365, today)
        if before <= 0:
            continue
        if after >= before:
            add("same_or_more", after - before)
        elif after <= 0:
            add("never_ordered_again", before)
        elif spent(s, today - PERIOD, today) <= 0:
            add("stopped_during_the_year", before - after)
        else:
            add("still_ordering", before - after)
            if after * 100 < before * LOW:
                add("still_ordering_down_over_a_third", before - after)
    lost = sum(out[k]["gbp"] for k in ("still_ordering", "stopped_during_the_year", "never_ordered_again"))
    return {**out, "lost": lost, "share_still_ordering": out["still_ordering"]["gbp"] / lost}


def by_stage(spend: dict[str, Spend], today: int) -> dict[str, dict[str, object]]:
    """The same money by lifecycle stage: a list by date starts at day 91, so it never shows the first group."""
    out = {k: {"customers": 0, "missing": 0.0} for k in ("still_ordering", "At risk", "Dormant", "Churned")}
    for s in spend.values():
        j = judge(s, today)
        if j["slowing"]:
            row = out["still_ordering" if j["now"] > 0 else stage_for(max(j["silent"], 91), 2)]
            row["customers"] += 1
            row["missing"] += j["normal"] - j["now"]
    return out


def by_segment(orders: list[dict[str, object]], spend: dict[str, Spend], today: int) -> list[dict[str, object]]:
    """The money missing today, by RFM segment and by the flow that segment gets."""
    segment = {c: v["segment"] for c, v in rfm(orders, reference_date(orders))["_by_customer"].items()}
    rows = {s: {"segment": s, "flow": AUTOMATION[s][0], "customers": 0, "slowing": 0, "still_ordering": 0,
                "missing": 0.0, "longest_silence": 0} for s in AUTOMATION}
    for c, s in spend.items():
        row, j = rows[segment[c]], judge(s, today)
        row["customers"] += 1
        row["longest_silence"] = max(row["longest_silence"], j["silent"])
        if j["slowing"]:
            row["slowing"] += 1
            row["still_ordering"] += j["now"] > 0
            row["missing"] += j["normal"] - j["now"]
    total = sum(r["missing"] for r in rows.values())
    return [{**r, "share": r["missing"] / total} for r in sorted(rows.values(), key=lambda r: -r["missing"])]


# The lists compared: a score for each customer, the highest are called first, 0 is not called.
LISTS = {
    "longest_silence": lambda j: j["silent"] if j["silent"] > 90 else 0,
    "win_back_stage": lambda j: j["year"] if stage_for(j["silent"], 2) == "At risk" else 0,
    "silent_biggest": lambda j: j["year"] if j["silent"] > 90 else 0,
    "year_on_year": lambda j: j["a_year_ago"] - j["now"] if j["under_last_year"] else 0,
    "own_times": lambda j: j["normal"] - j["now"] if j["normal"] and j["usual"] and j["silent"] > j["usual"] * LATE else 0,
    "most_missing": lambda j: j["normal"] - j["now"] if j["slowing"] and not j["not_yet"] else 0,
}
LIST_NAME = {
    "longest_silence": "No order for over 90 days, longest silence first",
    "win_back_stage": 'The win-back stage (silent 91-180 days), biggest first',
    "silent_biggest": "No order for over 90 days, biggest first",
    "year_on_year": "Year on year, as some ERPs show it: below two thirds of the same quarter a year before, most missing first",
    "own_times": "Late for their own times: silent for over double the days that usually pass between two of their orders, most missing first",
    "most_missing": "**This rule: below two thirds of their normal quarter, without who is not late yet, most missing first**",
}


def replay(spend: dict[str, Spend], calls: int = CALLS, start: date = FIRST_LIST, rounds: int = ROUNDS,
           low: int = LOW, period: int = PERIOD, late: float = LATE) -> dict[str, object]:
    """Monthly lists made with what was known that day, then what the people on them did.

    The money lost is what they spent less, in the 90 days after the list,
    than in the same 90 days a year before: a yardstick none of the lists
    uses. Someone who was not a customer a year before counts as zero.
    """
    known = []
    for i in range(rounds):
        today = start.toordinal() + 30 * i
        for c, s in spend.items():
            if s[0][0] > today:
                continue
            next_90 = spent(s, today, today + PERIOD)
            year_ago = spent(s, today - 365, today - 365 + PERIOD) if s[0][0] <= today - 364 else None
            known.append((i, c, judge(s, today, low, period, late), 0.0 if year_ago is None else year_ago - next_90, next_90))

    lists = {}
    for name, score in LISTS.items():
        last_call: dict[str, int] = {}
        month, called, active = [0.0] * rounds, 0, 0
        for i in range(rounds):
            ranked = sorted((-score(j), c, lost, j["now"] > 0) for m, c, j, lost, _ in known
                            if m == i and score(j) > 0 and i - last_call.get(c, -9) >= 3)
            for _, c, lost, still in ranked[:calls]:
                last_call[c] = i
                month[i] += lost
                called += 1
                active += still
        lists[name] = {"calls": called, "customers": len(last_call), "lost": sum(month), "by_month": month, "still_ordering": active / max(called, 1)}

    after = {}
    groups = {"slowing": lambda j: j["slowing"], "steady": lambda j: not j["slowing"],
              "slowing_season": lambda j: j["slowing"] and j["season"], "slowing_no_season": lambda j: j["slowing"] and j["season"] is False,
              "still_slowing": lambda j: j["slowing"] and j["now"] > 0, "still_steady": lambda j: not j["slowing"] and j["now"] > 0,
              # No order for a quarter: is it late for this customer? And has it happened before?
              "silent_not_yet": lambda j: j["not_yet"], "silent_late": lambda j: j["slowing"] and j["silent"] >= period and j["usual"] and not j["not_yet"],
              "silent_late_first_time": lambda j: j["slowing"] and j["silent"] >= period and j["usual"] and not j["not_yet"] and j["longest"] < j["silent"],
              "silent_late_again": lambda j: j["slowing"] and j["silent"] >= period and j["usual"] and not j["not_yet"] and j["longest"] >= j["silent"]}
    for name, belongs in groups.items():
        seen = [(j["normal"], n) for _, _, j, _, n in known if j["normal"] and belongs(j)]
        if not seen:
            continue
        after[name] = {
            "cases": len(seen), "of_normal": sum(n for _, n in seen) / sum(x for x, _ in seen),
            "back": sum(n * 100 >= x * LOW for x, n in seen) / len(seen), "no_order": sum(n <= 0 for _, n in seen) / len(seen)}
    return {"calls_a_month": calls, "lists": lists, "next_90_days": after}


def check(spend: dict[str, Spend], today: int) -> dict[str, object]:
    """What the page has to find on the same day: read by tests/calls.test.mjs."""
    seen = {c: judge(s, today) for c, s in spend.items() if s[0][0] <= today}
    slow = {c: j["normal"] - j["now"] for c, j in seen.items() if j["slowing"] and not j["not_yet"]}
    return {"today": date.fromordinal(today).isoformat(), "customers": len(seen), "slowing": len(slow),
            "still_ordering": sum(seen[c]["now"] > 0 for c in slow), "season": sum(seen[c]["season"] is True for c in slow),
            "missing": round(sum(slow.values()), 2), "not_yet": sum(j["not_yet"] for j in seen.values()),
            "top": sorted(slow, key=lambda c: (-round(slow[c], 2), c))[:20]}


def run() -> dict[str, object]:
    orders = read_orders()
    spend = spend_by_customer(orders)
    last = max(o["order_date"] for o in orders).toordinal()
    full_year = date(2011, 11, 30).toordinal()
    return {
        "dataset": "Online Retail II (UCI, CC BY 4.0)",
        "year_on_year": year_on_year(spend, full_year),
        "by_segment": by_segment(orders, spend, last),
        "by_stage": by_stage(spend, last),
        "replay": replay(spend),
        "other_tests": {name: {k: v["lost"] for k, v in replay(spend, *how)["lists"].items()} for name, how in
                        {"20_calls": (20,), "100_calls": (100,), "ten_months": (CALLS, date(2010, 12, 1), 10)}.items()},
        "other_rules": [{"low": low, "period": period, **{k: v["lost"] for k, v in replay(spend, low=low, period=period)["lists"].items()}}
                        for low, period in ((50, PERIOD), (60, PERIOD), (75, PERIOD), (LOW, 60), (LOW, 120))],
        "how_late": [{"late": late, **{f"{n}_calls": replay(spend, n, late=late)["lists"]["most_missing"]["lost"] for n in (20, CALLS, 100)}}
                     for late in (0, 1.5, LATE, 3)],
        "checks": [check(spend, day) for day in (last, date(2010, 12, 1).toordinal(), date(2011, 6, 1).toordinal())],
    }


def _rounded(x: object) -> object:
    if isinstance(x, float):
        return round(x, 4) if abs(x) < 10 else round(x)
    if isinstance(x, dict):
        return {k: _rounded(v) for k, v in x.items()}
    return [_rounded(v) for v in x] if isinstance(x, list) else x


def _md(r: dict[str, object]) -> str:
    y, p, seg = r["year_on_year"], r["replay"], r["by_segment"]
    who = (("still_ordering", "**Still ordering at the end of the year, but less**"), ("stopped_during_the_year", "Stopped during the year"),
           ("never_ordered_again", "Never ordered again"))
    a, best = p["next_90_days"], [s for s in seg if s["segment"] in ("Champions", "Loyal customers")]
    lists, o, st = p["lists"], r["other_tests"], r["by_stage"]

    def ahead(k: str) -> int:
        return sum(x > y for x, y in zip(lists["most_missing"]["by_month"], lists[k]["by_month"]))

    def rival(test: str) -> float:
        return max(v for k, v in o[test].items() if k != "most_missing")

    L = [
        "# Customers who are slowing down\n",
        "The lifecycle stages look at the date of the last order, the RFM segments also at everything bought so far. A "
        "customer who still orders, but half as much, looks healthy in both. *Online Retail II* (UCI, CC BY 4.0); the seller says many of its customers "
        "are wholesalers.\n",
        "## Who the lost money comes from\n",
        "Customers of the year to 30 November 2010, compared with the year after.\n",
        "| | Customers | Spent less | Share |", "| --- | ---: | ---: | ---: |",
        *(f"| {name} | {y[k]['customers']:,} | GBP {y[k]['gbp']:,.0f} | {y[k]['gbp'] / y['lost']:.0%} |" for k, name in who),
        "\nStill ordering means at least one order in the last 90 days of that year. Most of it is not small change: "
        f"{y['still_ordering_down_over_a_third']['customers']:,} of them fell by more than a third, and make GBP "
        f"{y['still_ordering_down_over_a_third']['gbp']:,.0f} of the GBP {y['still_ordering']['gbp']:,.0f}. In the same year "
        f"{y['same_or_more']['customers']:,} other customers spent GBP {y['same_or_more']['gbp']:,.0f} more.\n",
        "## Which flow those customers get today\n",
        "Normal quarter: the middle value of the four 90-day periods before the last one. Slowing down: the last "
        "90 days are below two thirds of it. Missing: the difference.\n",
        "| RFM segment | Flow | Customers | Slowing down | Of these, still ordering | Missing per quarter | Share |",
        "| --- | --- | ---: | ---: | ---: | ---: | ---: |",
        *(f"| {s['segment']} | {s['flow']} | {s['customers']:,} | {s['slowing']:,} | {s['still_ordering']:,} | GBP {s['missing']:,.0f} | {s['share']:.0%} |"
          for s in seg if s["slowing"]),
        f"\n**{sum(s['share'] for s in best):.0%} of the missing money is in the two best segments**, the ones that get the loyalty and "
        f"the referral flow. The scores rank customers against each other, so \"Loyal customers\" still holds people silent for "
        f"up to {next(s['longest_silence'] for s in seg if s['segment'] == 'Loyal customers')} days.\n",
        "By date of the last order: " + ", ".join(f"{name} {st[k]['customers']} customers and GBP {st[k]['missing']:,.0f}" for k, name in (
            ("still_ordering", "still ordering"), ("At risk", "silent for 91-180 days"), ("Dormant", "silent for longer"))) + ".\n",
        f"## Does the call list work? {ROUNDS} months replayed\n",
        f"{p['calls_a_month']} calls a month from {FIRST_LIST.day} {FIRST_LIST:%B %Y}, each list made only with what was known that day, nobody called "
        "twice in 90 days. The money is what the people on the list spent less, in the 90 days after it, than in the same "
        "90 days a year before. None of the lists uses that yardstick.\n",
        "| Who is called | Calls | Were still ordering | Money then lost |", "| --- | ---: | ---: | ---: |",
        *(f"| {LIST_NAME[k]} | {v['calls']} | {v['still_ordering']:.0%} | GBP {v['lost']:,.0f} |" for k, v in lists.items()),
        "\nWhat counts is to look at the money missing instead of the silence: the lists that do it come out ahead. The "
        f"year-on-year report is a good second, better in {ROUNDS - ahead('year_on_year')} months out of {ROUNDS}; this rule also judges customers "
        f"with less than two years of history. It comes first with 20 calls a month (GBP {o['20_calls']['most_missing']:,.0f}, best of the others "
        f"{rival('20_calls'):,.0f}), with 100 (GBP {o['100_calls']['most_missing']:,.0f} against {rival('100_calls'):,.0f}), and over ten months "
        f"from December 2010, when there is no year before to compare with (GBP {o['ten_months']['most_missing']:,.0f} against "
        f"{rival('ten_months'):,.0f} for the customers late for their own times, the best of the others there).\n",
        "### How much this depends on the two numbers of the rule\n",
        "| On the list below | Quarter | Silent, biggest first | Year on year | This rule |", "| ---: | ---: | ---: | ---: | ---: |",
        *(f"| {x['low']}% | {x['period']} days | GBP {x['silent_biggest']:,.0f} | GBP {x['year_on_year']:,.0f} | GBP {x['most_missing']:,.0f} |" for x in
          sorted([*r["other_rules"], {"low": LOW, "period": PERIOD, **{k: v["lost"] for k, v in lists.items()}}], key=lambda x: (x["period"], x["low"]))),
        "\nThe lead over the year-on-year report is small: with a limit of half instead of two thirds that report is the better one. "
        "If the ERP already has it, start from that. And the quarter has to be longer than the usual time between two orders: with 60 "
        "days, customers who order every two or three months look as if they were slowing down, and the list does worse than the one by date.\n",
        "### Silent, but not late yet\n",
        f"A quarter without orders is not news about someone who usually orders every two months. So who has been silent for the whole quarter, but for no "
        f"longer than double the days that usually pass between two of their orders, is left alone. It takes at least {ORDERS} orders to say \"usually\".\n",
        "| Left alone up to | 20 calls a month | 50 | 100 |", "| --- | ---: | ---: | ---: |",
        *(f"| {str(x['late']) + ' times their usual days' if x['late'] else 'nobody left alone'} | GBP {x['20_calls']:,.0f} | GBP {x['50_calls']:,.0f} | GBP {x['100_calls']:,.0f} |"
          for x in r["how_late"]),
        "\nDouble was not chosen on these data: it is the limit in [the articles by Antonio De Bellis](https://www.innovareinazienda.it/perche-la-regola-piu-precisa-puo-funzionare-peggio/) "
        f"that this part comes from. In the 90 days after, who was left alone spends {a['silent_not_yet']['of_normal']:.0%} of their normal quarter, who was silent for "
        f"longer {a['silent_late']['of_normal']:.0%}: {a['silent_late_first_time']['of_normal']:.0%} if they had never been silent for that long, "
        f"{a['silent_late_again']['of_normal']:.0%} if it had happened before. The list says which of the two it is.\n",
        "Alone, this comparison makes a worse list (see the first table): here it only takes names off. The page also uses it one product line at a time, "
        "to find who is late with a product they always reorder and still buys the rest. **That part is not measured here: these orders have no product lines.**\n",
        f"In the 90 days after, customers who are slowing down spend {a['slowing']['of_normal']:.0%} of their normal quarter, the others "
        f"{a['steady']['of_normal']:.0%}. {a['slowing']['back']:.0%} of those slowing down go back above two thirds without a call that we know of. "
        "It is not a forecast of who will leave: among those who still ordered, the ones slowing down then went 90 days without an order "
        f"no more often than the others ({a['still_slowing']['no_order']:.0%} against {a['still_steady']['no_order']:.0%}). They stay, and stay "
        f"smaller: {a['still_slowing']['of_normal']:.0%} of normal.\n\n"
        "Those who bought almost nothing in the same quarter a year before (under a third of normal) are a case apart: as a group they go "
        f"back to {a['slowing_season']['of_normal']:.0%} of normal, the rest stay at {a['slowing_no_season']['of_normal']:.0%}. The list says when it may "
        "only be their season.\n",
        "That most of the money can leak from customers who stay is not a discovery of this report: for banks that serve companies "
        "[BCG](https://www.bcg.com/publications/2017/financial-institutions-marketing-sales-how-banks-close-back-door-attrition) "
        "put closed accounts at 1-2% of revenue, and accounts that shrink at 9-13%.\n",
        "## Boundary\n",
        "This says which list puts the most money at risk in front of a salesperson. It does not say how much of it a "
        "call saves: that takes a test, with some customers left alone. One UK retailer, 2009-2011; returns were "
        "removed from these data. Relationships are observational, not causal.\n",
    ]
    return "\n".join(L)


def main() -> None:
    result = run()
    METRICS_PATH.write_text(json.dumps(_rounded(result), indent=2, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    REPORT_PATH.write_text(_md(result), encoding="utf-8", newline="\n")
    lists = result["replay"]["lists"]
    page = {"lists": {k: v["lost"] for k, v in lists.items()},
            "year_on_year_better": sum(e > o for o, e in zip(lists["most_missing"]["by_month"], lists["year_on_year"]["by_month"]))}
    PAGE_DATA_PATH.write_text(
        "// Written by src/crm_slowing.py: do not edit by hand.\nconst REAL = " + json.dumps(_rounded(page)) + ";\n",
        encoding="utf-8", newline="\n")
    print(f"Wrote {REPORT_PATH.relative_to(ROOT)}, {METRICS_PATH.relative_to(ROOT)} and {PAGE_DATA_PATH.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
