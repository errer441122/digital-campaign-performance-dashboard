# Who to call this week: a call list for B2B sales teams, from the orders they already have

🇮🇹 **In italiano:** uno strumento per reti commerciali B2B. Parte dagli ordini che sono già nel gestionale, guarda ogni quanto ogni cliente riordina ogni prodotto e quanto tempo è passato dall'ultima volta, e prepara la lista della settimana per ogni commerciale: chi chiamare, perché, e chi lasciare stare. [Apri la pagina in italiano](https://errer441122.github.io/digital-campaign-performance-dashboard/call.html?lang=it).

**They still order. Just less.** A customer who buys everything except the coffee looks fine in any list by date of the last order. This page finds them in the orders of any ERP, and tells each salesperson who to call this week, why, and who to leave alone.

It is not a CRM, nor an RFM tool for online shops. It is for companies whose salespeople look after customers who reorder: wholesalers, spare parts, packaging, office supplies.

[![The list of one salesperson of an invented company: what to do, which customer, why, and how much money is missing](assets/call_list.png)](https://errer441122.github.io/digital-campaign-performance-dashboard/call.html)

**[Open the page](https://errer441122.github.io/digital-campaign-performance-dashboard/call.html)** and press "Try with an invented company". The orders you paste stay in your browser, and the page writes to nobody.

## How it decides

1. **Every customer has their own times:** how often they usually order each product, and how long ago the last time was.
2. **Call** who has gone without a product for more than double their usual time, even if they still buy the rest, and who spent less than two thirds of their normal in the last 90 days.
3. **No more names than calls:** five a week for each salesperson, or the number you choose, where the most money is missing.
4. **Leave alone** who is not late yet, who was heard from in the last 30 days, and who asked not to be called.

There is no AI inside: sums and dates, so anyone can check a line by hand.

This is the approach Antonio De Bellis describes in his articles for sales managers (in Italian): [the data you cannot buy](https://www.innovareinazienda.it/il-dato-che-non-si-compra/), [the alert that gets read](https://www.innovareinazienda.it/l-avviso-che-viene-letto/), [why the more precise rule can work worse](https://www.innovareinazienda.it/perche-la-regola-piu-precisa-puo-funzionare-peggio/). He has no part in this project.

<details>
<summary><b>The exact rules</b></summary>

| | |
| --- | --- |
| Usual time | The middle value of the days between two orders, with at least 4 orders |
| Late with a product | Silent for more than double that time, and less than a year. Not for who reorders more often than every 10 days: any holiday would be an alert |
| Normal | The middle value of the four 90-day periods before the last one: one big order does not move it. Two of the four are enough |
| Not late yet | No order in the last 90 days, but not for more than double their usual time |
| Ask first | There is a credit note in the last 90 days: maybe a complaint is open |
| "Maybe it is their season" | The same months a year ago were under a third of normal |
| Two codes, one VAT number | One customer. Otherwise the old code looks lost, and someone calls |
| "Do not contact" | Anything written there is a no |
| Rows it cannot read | Listed with the reason, never guessed. A file with the month first (12/31/2026) is refused |

</details>

## In a company

On Monday someone exports at least one year of orders and pastes them. Customer, date and amount are enough; with the product line and the salesperson it says much more. Out come one message for each salesperson, the whole list for Excel, and a file for the email tool, so that marketing stops the offers to those customers until sales has talked to them.

## Does it work?

I tried it on 36,694 real orders of a UK seller (public data): one list a month for seven months, 50 names each. This is how much less those customers then spent than the year before.

| Who is called | Money then lost |
| --- | ---: |
| Silent for over 90 days, biggest customers first | £282,772 |
| Late for their own times, and nothing else | £378,781 |
| Below the same months of the year before | £389,979 |
| **This list** | **£489,141** |

In one year, 43% of the money lost was from customers who still ordered at the end of it. The comparison with the year before is a good second, better in 2 months out of 7: if your ERP already has it, start from that. [All the numbers, also those against this list](analysis/crm_slowing.md).

## Does this already exist?

Yes, as software for distributors: [Sugar Predict](https://sugarai.com/product/sugar-predict) (once sales-i), [Proton](https://www.proton.ai/crm-overview) and [White Cup](https://whitecupsolutions.com/nexus/) read the orders in the ERP and point out who buys less. This is the small version, for a company that has an order export and a spreadsheet: a free page, nothing to buy or to connect.

## What it does not say

- Why they stopped, or whether a call brings the money back: one customer in three recovers anyway, as far as we know without a call.
- How well the part on single products works. The real orders do not say the product, so it is tried only on the invented company.
- How it does in a real sales team: nobody has used it in one yet.

## Technical part

- **The page:** `src/call_page.html`, its rule in [`docs/calls.js`](docs/calls.js), the invented company in [`docs/example.csv`](docs/example.csv). The same rule on the real orders: [`src/crm_slowing.py`](src/crm_slowing.py).
- **Who those customers are** (RFM, cohorts, historical value): [online report](https://errer441122.github.io/digital-campaign-performance-dashboard/), [segments and cohorts](analysis/crm_retention.md), [stages by last order](analysis/crm_lifecycle.md), [Excel](dashboard/crm_dashboard.xlsx).
- **Data and checks:** [source, licence and cleaning](data/REAL_DATA_PROVENANCE.md), [`tests/`](tests), [the same numbers with pandas and DuckDB](notebooks/cross_check.ipynb).

```bash
python src/crm_slowing.py && python src/build_web_dashboard.py
python -m pytest -q && node --test tests/calls.test.mjs
```

I come from digital marketing, not from software: I built this with AI coding assistants, which wrote most of the code. The repository keeps its old name because my CV links to it. Code: MIT. Data: UCI *Online Retail II*, CC BY 4.0.
