# CRM retention: which customers are slowing down, and who to call this week

🇮🇹 **In italiano:** incolli gli ordini del gestionale e ottieni, per ogni commerciale, chi chiamare questa settimana: quanto manca rispetto al suo trimestre normale, che cosa ha smesso di comprare, chi lasciare tranquillo. Alla base c'è l'analisi dei clienti (RFM, coorti, valore storico) su 36.694 ordini veri. [Apri la pagina in italiano](https://errer441122.github.io/digital-campaign-performance-dashboard/call.html?lang=it).

**They still order. Just less.** In one year of real orders, 43% of the money lost was
from customers who still ordered at the end of it. A win-back list looks at the date
of the last order, an RFM segment also at everything bought so far: neither sees who
is buying less. So 76% of the missing money is in the two best segments, the ones that
get loyalty offers and referral requests. The segment that gets the win-back emails
has 23%.

In a company, three offices see a piece each. The sales manager sees the total, where
new customers hide what the old ones no longer buy. The salesperson hears from the
customers who call. Marketing sends loyalty offers without knowing that they buy less.
This gives all three the same list.

[![The list for one week of an invented company: who to ask about first, who to call, how much is missing and what they stopped buying](assets/call_list.png)](https://errer441122.github.io/digital-campaign-performance-dashboard/call.html)

| In | What happens | Out |
| --- | --- | --- |
| The orders of the ERP, at least one year, pasted from Excel or as a CSV | Each customer is compared with their own past: the last 90 days against the middle one of the four quarters before. No AI: these are sums and dates | Who to call this week, for each salesperson, with the money missing and what they stopped buying. Who to write to. Who to leave alone. A file for the email tool, to take them out of the loyalty flow |

**[Open the call list](https://errer441122.github.io/digital-campaign-performance-dashboard/call.html)** and
press "Try with an invented company" · **[RFM report](https://errer441122.github.io/digital-campaign-performance-dashboard/)** ·
[segments and cohorts](analysis/crm_retention.md) · [lifecycle stages](analysis/crm_lifecycle.md) ·
[who is slowing down](analysis/crm_slowing.md) · [same numbers with pandas and DuckDB](notebooks/cross_check.ipynb)

The orders stay in your browser, and the page never writes to anyone: people do.

> The repository keeps its old name because my CV links to it. There is no advertising data here: for campaigns against ERP orders see [`b2b-campaign-erp-reconciliation`](https://github.com/errer441122/b2b-campaign-erp-reconciliation).

## The rules, and where they come from

| Rule | Why |
| --- | --- |
| **Normal** is the middle value of the four quarters before the last one | One big order does not move it. Two of those quarters are enough, so a year of orders will do |
| **On the list** under two thirds of normal, most missing money first | Seven months of real orders played again, 50 calls a month: see below |
| **Ask first** when there is a credit note in the last quarter | Maybe there is a complaint open: a sales call would be out of place |
| **"Maybe it is their season"** when the same months a year ago were under a third of normal | Those customers, as a group, went back to 103% of normal. The others stayed at 70% |
| **Leave alone** for 30 days after a contact, and always if they asked for it: anything written in "do not contact" counts as a no | The 30 days are a choice, not measured. The no is not up for discussion |
| Two codes with the same VAT number are one customer | Otherwise the old code looks like a lost customer, and someone calls |

The numbers are fields on the page.

## Does the list find the money?

What the customers on each list then spent less than a year before, GBP:

| Who is called | Money then lost |
| --- | ---: |
| Silent for 91-180 days, the win-back window, biggest first | 140,602 |
| Silent for over 90 days, biggest first | 282,772 |
| Year on year, most missing first | 389,979 |
| **This list** | **474,375** |

**The honest reading.** Looking at the money instead of the date is what counts. The
lead over the year-on-year report is small: that report is better in 3 months out of
7, and ahead if the limit is half instead of two thirds. If your ERP already has it,
start from that. With a "quarter" of 60 days this list does worse than the one by
date: it has to be longer than the usual time between two orders.

## Does this already exist?

Partly. Business Central has a [report by customer](https://learn.microsoft.com/en-au/dynamics365/business-central/sales-powerbi-sales-by-customer)
to compare with the past, and large distributors buy pricing software that looks for
these customers. This is for the company that has an order export and a spreadsheet:
it works with any ERP, and it also knows about credit notes, recent contacts, people
who said no and double codes.

That most of the money can leak from customers who stay is not my discovery.
[BCG](https://www.bcg.com/publications/2017/financial-institutions-marketing-sales-how-banks-close-back-door-attrition)
measured it for banks that serve companies: accounts closed cost 1-2% of revenue,
accounts that shrink 9-13%.

## What is real and what is not

| Real | Not real |
| --- | --- |
| 36,694 orders of a UK seller of gift items, 2009-2011, [many of whose customers are wholesalers](https://archive.ics.uci.edu/dataset/502/online+retail+ii) | The company in the example: 80 customers written by a script, with the mistakes real exports have |
| The rule of the page runs on those same orders in the [tests](tests/calls.test.mjs), and finds the same customers as the Python analysis | Nobody has used it in a company yet |

**What it does not say.** It does not foresee who will leave: customers who slowed down
then went a quarter without orders no more often than the others (24% against 28%).
They stayed, but smaller, at 71% of their normal quarter. And it says who to call, not
that the call brings the money back: one in three went back above two thirds of normal
without a call that we know of. To know, leave some customers uncalled and compare.

**Rows it refuses to judge** are listed, not guessed: no customer, a date that does not
exist or is in the future, no amount. A file with the month first (12/31/2026) is
refused, because half of it would be read wrong in silence.

## The analysis behind it (36,694 net orders · 5,864 real customers · GBP)

Dataset: *Online Retail II* (UCI Machine Learning Repository, CC BY 4.0, UK online retailer Dec 2009 – Dec 2011; full SHA256 provenance and cleaning rules in [`data/REAL_DATA_PROVENANCE.md`](data/REAL_DATA_PROVENANCE.md)).

- **Data hygiene applied:** deduplicated the 1–9 Dec 2010 two-sheet overlap (`22,523` rows) and **removed 275 same-day full cancellations worth £472,927.17** (including the two largest raw invoices in the archive, £168,470 and £77,184), recomputing customer acquisition dates on surviving orders only.
- **RFM revenue concentration:** **Champions** represent **26.1%** of customers and generate **71.5%** of the **£16.96M** net revenue.
- **Repeat-purchase timing:** among customers observed for a full 365-day window (excluding the left-censored first month `2009-12`), **half of returning buyers place their second order within 71 days**.
- **Methodology boundaries:**
  - *Historical CLV by country* measures observed historical spend per acquired customer (`SUM(revenue) / customers`, minimum `n >= 30` per country), **not** a predictive probabilistic CLV model (such as BG/NBD + Gamma-Gamma).
  - *RFM `"At risk"`* (composite R/F/M quintile segment) and *Lifecycle `"At risk"`* (strictly recency-based 91–180 days since last order) measure two distinct cuts and are reported separately in `analysis/crm_retention.md` vs `analysis/crm_lifecycle.md`.
  - Earlier simulated Markov attribution / GA4 / budget exercises were intentionally retired and preserved under git tag [`october-2026`](https://github.com/errer441122/digital-campaign-performance-dashboard/tree/october-2026).

## Run it

Python and Node, nothing to install for the analysis. GitHub Actions runs all of this on every
change, and the numbers again with `pandas` and DuckDB SQL.

```bash
python src/validate_data.py
python src/crm_retention.py
python src/crm_lifecycle.py
python src/crm_slowing.py
python src/build_web_dashboard.py
python -m pytest -q
node --test tests/calls.test.mjs
```

| Path | Content |
| --- | --- |
| `docs/call.html`, `docs/calls.js` | The call list, and its rule in one file |
| `docs/example.csv` | The invented company |
| `src/crm_slowing.py` | The same rule on the real orders, and the test against the other lists |
| `src/crm_retention.py` | RFM segments, cohorts, historical value, time to second order |
| `src/crm_lifecycle.py` | Lifecycle stages, with the same thresholds as [`klaviyo-lifecycle-lab`](https://github.com/errer441122/klaviyo-lifecycle-lab) |
| `dashboard/crm_dashboard.xlsx` | Segments, value by country and cohorts in Excel |
| `src/build_web_dashboard.py`, `src/call_page.html` | They write the two pages in `docs/` |
| `src/prepare_real_data.py`, `data/` | The cleaner, the 36,694 orders, their source and SHA256 |
| `notebooks/cross_check.ipynb`, `tests/` | The checks |

## How it was built

I come from digital marketing, not from software: I built this with AI coding
assistants, which wrote most of the code.
Code: MIT. Data: UCI *Online Retail II*, CC BY 4.0.
