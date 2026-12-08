# CRM Retention, RFM Segmentation & Cohort Analytics (UCI Online Retail II)

> **Repository name & scope note:** the URL `digital-campaign-performance-dashboard` is kept stable for existing CV/portfolio links, but **this repository does not contain paid ad-campaign spend data** — it focuses strictly on order-level CRM retention, RFM segmentation, cohorts and historical CLV on public UCI orders.
>
> **Looking for the B2B Campaign-to-Order Reconciliation workbook?** It lives in its own dedicated repository: **[`b2b-campaign-erp-reconciliation`](https://github.com/errer441122/b2b-campaign-erp-reconciliation)** ([live page](https://errer441122.github.io/b2b-campaign-erp-reconciliation/)).

**[Open the interactive report](https://errer441122.github.io/digital-campaign-performance-dashboard/)** · **[RFM & Cohort tables](analysis/crm_retention.md)** · **[Lifecycle stages](analysis/crm_lifecycle.md)** · **[Pandas & DuckDB cross-check notebook](notebooks/cross_check.ipynb)**

---

## Headline Results (36,694 Net Orders · 5,864 Real Customers · GBP)

Dataset: *Online Retail II* (UCI Machine Learning Repository, CC BY 4.0, UK online retailer Dec 2009 – Dec 2011; full SHA256 provenance and cleaning rules in [`data/REAL_DATA_PROVENANCE.md`](data/REAL_DATA_PROVENANCE.md)).

- **Data hygiene applied:** deduplicated the 1–9 Dec 2010 two-sheet overlap (`22,523` rows) and **removed 275 same-day full cancellations worth £472,927.17** (including the two largest raw invoices in the archive, £168,470 and £77,184), recomputing customer acquisition dates on surviving orders only.
- **RFM revenue concentration:** **Champions** represent **26.1%** of customers and generate **71.5%** of the **£16.96M** net revenue.
- **Repeat-purchase timing:** among customers observed for a full 365-day window (excluding the left-censored first month `2009-12`), **half of returning buyers place their second order within 71 days**.
- **Methodology boundaries:**
  - *Historical CLV by country* measures observed historical spend per acquired customer (`SUM(revenue) / customers`, minimum `n >= 30` per country), **not** a predictive probabilistic CLV model (such as BG/NBD + Gamma-Gamma).
  - *RFM `"At risk"`* (composite R/F/M quintile segment) and *Lifecycle `"At risk"`* (strictly recency-based 91–180 days since last order) measure two distinct cuts and are reported separately in `analysis/crm_retention.md` vs `analysis/crm_lifecycle.md`.
  - Earlier simulated Markov attribution / GA4 / budget exercises were intentionally retired and preserved under git tag [`october-2026`](https://github.com/errer441122/digital-campaign-performance-dashboard/tree/october-2026).

---

## Run Locally & Verify

Pure Python standard library for the core analytics pipeline (`src/crm_retention.py`, `src/crm_lifecycle.py`, `src/build_web_dashboard.py`), cross-checked against `pandas` and DuckDB SQL in `notebooks/cross_check.ipynb` on every push in CI.

```bash
python src/validate_data.py
python src/crm_retention.py
python src/crm_lifecycle.py
python src/build_web_dashboard.py
python -m pytest -q
```

## Repository Structure

| Path | Content |
| --- | --- |
| `data/online_retail_orders.csv` | Cleaned 36,694-order dataset (SHA256-verified in CI) |
| `data/REAL_DATA_PROVENANCE.md` | Source URL, CC BY 4.0 citation, cleaning rules & SHA256 |
| `src/prepare_real_data.py` | Reproducible cleaner (overlap dedup + same-day cancellation removal) |
| `src/crm_retention.py` | Tie-safe RFM quintiles, right-censored cohorts, historical CLV & time to 2nd order |
| `src/crm_lifecycle.py` | Recency/order-count lifecycle stages (same thresholds used in `klaviyo-lifecycle-lab`) |
| `src/build_web_dashboard.py` | Self-contained HTML/CSS report generator (`docs/index.html` & `docs/analysis.html`) |
| `notebooks/cross_check.ipynb` | Independent verification against `pandas` & DuckDB SQL (executed in CI) |
| `tests/` | Unit & WCAG 4.5:1 heatmap contrast regression tests |

## How It Was Built & License

Digital Marketing background, built transparently with AI coding assistants; data cleaning decisions, metric boundaries, and cross-check verification are audited directly. Code: MIT. Dataset: UCI *Online Retail II* (CC BY 4.0).
