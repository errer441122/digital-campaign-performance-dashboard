# Customer lifecycle stages

Purchase recency and order count for 5,864 customers in *Online Retail II* (UCI, CC BY 4.0). Revenue is each stage's historical spend, so it shows what is at stake, not a forecast.

| Stage | Rule | Customers | Share | Historical revenue | Revenue share | Recommended action |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| New | last order within 90 days, 1 order | 366 | 6% | GBP 139,412 | 1% | Onboarding / second-purchase nudge |
| Repeat | last order within 90 days, 2+ orders | 2,520 | 43% | GBP 13,581,113 | 80% | Loyalty / cross-sell flow |
| At risk | last order 91-180 days ago | 586 | 10% | GBP 1,037,839 | 6% | Win-back sequence |
| Dormant | last order 181-365 days ago | 788 | 13% | GBP 948,645 | 6% | Reactivation offer |
| Churned | last order more than 365 days ago | 1,604 | 27% | GBP 1,251,614 | 7% | Low-cost reactivation, then sunset |

The thresholds are a convention, not something this dataset proves. Relationships are observational, not causal.
