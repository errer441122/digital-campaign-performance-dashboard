# CRM & Retention (real data)

**36,694 real orders** from 5,864 customers — *Online Retail II* (UCI, CC BY 4.0), see `data/REAL_DATA_PROVENANCE.md`. Recency reference date: 2011-12-10 (last order + 1 day).

## RFM lifecycle segments → automation

| Segment | Customers | Share | Revenue | Automation flow | Trigger |
| --- | ---: | ---: | ---: | --- | --- |
| Champions | 1,532 | 26% | GBP 12,129,389 | VIP & referral flow | RFM in top quintiles |
| Loyal customers | 934 | 16% | GBP 2,219,996 | Cross-sell & loyalty tier | ≥2 orders, recent |
| At risk | 1,173 | 20% | GBP 1,330,260 | Win-back sequence | Recency in 2nd quintile |
| Hibernating | 1,050 | 18% | GBP 447,228 | Low-cost reactivation then sunset | Low recency and value |
| Can't lose them | 120 | 2% | GBP 371,668 | High-touch reactivation | High value, lapsed |
| New / promising | 582 | 10% | GBP 252,520 | Welcome / onboarding series | Recent first order, low freq/value |
| Needs attention | 473 | 8% | GBP 207,563 | Targeted reactivation offer | Recency slipping |

## Cohort retention (repeat-purchase, by signup month)

| Cohort | Customers | M0 | M1 | M2 | M3 | M4 | M5 | M6 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2009-12 | 953 | 100% | 35% | 33% | 42% | 38% | 36% | 38% |
| 2010-01 | 383 | 100% | 20% | 31% | 31% | 26% | 30% | 26% |
| 2010-02 | 373 | 100% | 24% | 23% | 29% | 25% | 20% | 19% |
| 2010-03 | 441 | 100% | 19% | 23% | 24% | 23% | 20% | 25% |
| 2010-04 | 293 | 100% | 19% | 19% | 16% | 18% | 23% | 28% |
| 2010-05 | 252 | 100% | 15% | 17% | 17% | 18% | 26% | 21% |
| 2010-06 | 268 | 100% | 18% | 19% | 21% | 23% | 29% | 13% |
| 2010-07 | 187 | 100% | 16% | 18% | 29% | 29% | 13% | 11% |
| 2010-08 | 161 | 100% | 19% | 30% | 32% | 17% | 12% | 10% |
| 2010-09 | 241 | 100% | 23% | 24% | 13% | 9% | 10% | 14% |
| 2010-10 | 375 | 100% | 25% | 15% | 13% | 9% | 8% | 13% |
| 2010-11 | 325 | 100% | 18% | 10% | 10% | 8% | 9% | 13% |
| 2010-12 | 76 | 100% | 9% | 5% | 9% | 12% | 7% | 5% |
| 2011-01 | 71 | 100% | 15% | 21% | 20% | 21% | 14% | 15% |
| 2011-02 | 124 | 100% | 15% | 15% | 19% | 22% | 15% | 15% |
| 2011-03 | 179 | 100% | 18% | 22% | 20% | 22% | 15% | 21% |
| 2011-04 | 106 | 100% | 25% | 20% | 20% | 18% | 24% | 18% |
| 2011-05 | 111 | 100% | 23% | 24% | 16% | 22% | 21% | 26% |
| 2011-06 | 108 | 100% | 23% | 21% | 27% | 20% | 29% | — |
| 2011-07 | 101 | 100% | 22% | 31% | 28% | 35% | — | — |
| 2011-08 | 106 | 100% | 27% | 31% | 26% | — | — | — |
| 2011-09 | 189 | 100% | 27% | 38% | — | — | — | — |
| 2011-10 | 222 | 100% | 32% | — | — | — | — | — |
| 2011-11 | 191 | 100% | — | — | — | — | — | — |
| 2011-12 | 28 | 100% | — | — | — | — | — | — |

M0 is the acquisition month (100% by construction); later columns are the share of the cohort that placed another order in that month offset. — marks a month the data does not fully cover yet (the last complete month is 2011-11): late cohorts are right-censored, not churned.

## Time to second order

3,347 customers whose first order came at least 365 days before the data ends, so each had a full year to come back (2009-12 is left out: it also holds customers acquired before the data starts). A second order is the first one on a later day; a second invoice on the same day is the same visit.

| | By day 30 | By day 60 | By day 90 | By day 180 | By day 365 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Share that ordered again | 16% | 31% | 41% | 57% | 70% |

Of the customers who came back within a year, half did so within **71 days**. A second-order email belongs before that point.

## Historical CLV by country

Online Retail II has no media/channel field, so lifetime value is broken down by **country**. Only countries with ≥ 30 customers are ranked (smaller ones are too noisy to compare).

| Country | Customers | Orders/customer | AOV | Historical CLV |
| --- | ---: | ---: | ---: | ---: |
| Germany | 107 | 7.33 | GBP 541.48 | GBP 3967.46 |
| France | 93 | 6.48 | GBP 570.13 | GBP 3696.66 |
| United Kingdom | 5,337 | 6.25 | GBP 421.21 | GBP 2632.31 |
| Spain | 39 | 3.77 | GBP 692.64 | GBP 2610.72 |

_37 smaller countries (288 customers, GBP 2,039,865 revenue) are pooled and not ranked._

Among comparable markets, **Germany** shows the highest historical CLV (GBP 3,967) and **Spain** the lowest (GBP 2,611). Acquisition and CRM treatment should weigh realised lifetime value by market, not first-order value alone.

## Boundary

Real public transactional data (Online Retail II, UCI, CC BY 4.0) — no synthetic values in this analysis. Provenance and cleaning rules: `data/REAL_DATA_PROVENANCE.md`. Relationships are observational, not causal; the data is one UK retailer 2009-2011 and does not generalise to other businesses.
