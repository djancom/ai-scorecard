# AI Stocks Scorecard

A free static page of TickerSymbolYOU's Q4 2026 AI stocks scorecard: how well-positioned AI companies are in this quickly changing market, and who passes the most tests.

Live site: https://djancom.github.io/ai-scorecard/

## What is live, and what is not

**Off 52-week high** is live. The page pulls the latest price and 52-week high from Yahoo Finance through the existing Cloudflare Worker `atalaya-data` (`https://atalaya-data.djancom.workers.dev/s/quote`), on each page load only. If a quote cannot be fetched, it tries a one-year daily chart (`/s/chart?range=1y`) and, if that also fails, shows the TSY figure. There is no paid feed and no scheduled job.

All other columns — own-growth, forward P/E, China sales, challengers, backlogs, and the score out of 5 — are hand-entered from the TSY screen, Q4 2026, in [`fundamentals.json`](fundamentals.json).

The table is sorted by score (high to low) by default, with TSY's screen order as the tie-break. Click a column header to re-sort.

SK hynix is shown under TSY's ticker SKHY. The live quote uses `SKHY` first, then `000660.KS` if needed.

## Credit

Inspired by [@TickerSymbolYOU](https://www.youtube.com/@TickerSymbolYOU). This is our own page, not affiliated with TSY.

Not investment advice.
