# Development Log

Personal Forex and Gold (`XAU/USD`) market analysis and research workspace. No brand name, logo, mascot, company identity, broker execution, or fabricated market data.

## Current Phase

All application phases (Phases 1–7) are **implemented, compiled, unit-tested, and smoke-tested locally**. Live external integrations await user-supplied credentials in `.env.local` (Supabase project + market data API key + optional AI key).

## Verification Status

| Check | Status | Details |
|---|---|---|
| TypeScript (`npm.cmd run typecheck`) | Passed | 0 errors (`tsc --noEmit`) |
| Unit Tests (`npm.cmd test`) | Passed | 4 test files, **20 / 20 tests passing** (`vitest run`) |
| Production Build (`npm.cmd run build`) | Passed | Next.js 16.5.3 (Turbopack), 9 static pages, 18 API routes + auth callback + proxy middleware |
| Runtime Smoke Test (`next start` on `127.0.0.1:3100`) | Passed | All 9 pages returned `HTTP 200`; `/api/status` returned `HTTP 200`; unconfigured market data & Supabase routes honestly returned `HTTP 503` with setup instructions |
| Secret Exposure Audit | Passed | Zero server secrets (`SERVICE_ROLE_KEY`, provider API keys, AI keys, `CRON_SECRET`) accessed in client components |

## Completed Features

- **Phase 1 — Terminal UI**: Dark charcoal/black responsive financial terminal interface with sidebar (Dashboard, Market Watch, Chart Analysis, Strategy Lab, Backtesting, Trade Journal, Alerts, Settings), top navigation bar (selected instrument, market data status, timeframe selector, search, auth/profile), tabular numeric typography, TradingView Lightweight Charts v5 candlestick + overlay + drawing tools, and Recharts equity/drawdown/monthly charts.
- **Phase 2 — Supabase Backend & Database**: Full PostgreSQL migration (`supabase/migrations/0001_initial_schema.sql`) with 12 tables, UUID primary keys, UTC timestamps, foreign keys, indexes, updated_at triggers, signup profile trigger, and Row Level Security on every table. Next.js 16 `src/proxy.ts` SSR session refresh and route guard. Server-side Zod v4 validated CRUD API routes.
- **Phase 3 — Real Market Data Provider Layer**: Provider abstraction (`twelve_data`, `oanda`, `alpha_vantage`) with strict UTC timestamp parsing, OHLC validation, deduplication, weekend-aware gap detection, rate-limit/retry handling, in-memory + PostgreSQL caching (`market_candles`), sync logging (`provider_sync_log`), and explicit freshness labels (`realtime`, `delayed`, `historical`, `cached`).
- **Phase 4 — Technical Analysis Engine**: Strictly causal non-repainting calculations for EMA (9/20/50/200), SMA 20, RSI 14, MACD, Bollinger Bands, ATR 14, ADX/+DI/-DI, Stochastic RSI, VWAP (only when genuine volume exists), trend classification, causal swing highs/lows, S/R clustering, breakout & pullback detection, volatility regime, and multi-timeframe comparison.
- **Phase 5 — Strategy Engine**: Configurable multi-indicator strategy definitions with immutable versioning, long/short/both rules, ATR/pips/percent SL, RR/ATR/pips TP, UTC session filters, risk-based position sizing, and example research template (clearly marked unvalidated).
- **Phase 6 — Historical Backtesting**: Zero-lookahead next-bar-open simulator using genuine historical candles only; spread, commission, and slippage modeling; conservative `conservative_sl_first` assumption for ambiguous intrabar touches; metrics (win rate, profit factor, expectancy, avg R, max drawdown, duration, long/short breakdown, equity curve, monthly returns); small-sample warning (< 30 trades); missing candle warnings; out-of-sample split & walk-forward fold summaries.
- **Phase 7 — Gated Live Signal Alerts & Optional AI Assistant**: Alerts default to inactive and cannot activate without both a configured real market data provider AND a linked completed historical backtest (minimum 60 candles) — enforced at BOTH PostgreSQL (`chk_alert_requires_backtest`) and API route levels. Closed candles required by default. Optional server-side AI assistant (`gemini` or `openai`) receives only verified numerical data and stays isolated from the deterministic strategy engine.

## Market Data Provider Evaluation

| Provider | Forex & XAU/USD | Historical Depth | Free Tier Rate Limits | Intraday Free? | Volume | Personal Use |
|---|---|---|---|---|---|---|
| **Twelve Data** | Yes (`EUR/USD`, `XAU/USD`) | Up to 5,000 points/req | 8 credits/min, 800 credits/day | Yes | Not always on spot FX | Yes (non-commercial) |
| **OANDA v20** | Yes (`EUR_USD`, `XAU_USD`) | Up to 5,000 candles/req (back to 2005) | 120 req/sec, max 2 new conn/sec | Yes (practice account) | Tick volume included | Yes (practice account) |
| **Alpha Vantage** | Yes (`FX_*`) | Daily deep history | 25 req/day | No (`FX_INTRADAY` paid, $49.99/mo+) | Usually unavailable | Yes (non-commercial) |

## API / Environment Setup Instructions

Copy `.env.example` to `.env.local` and populate:
1. **Supabase**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`. Apply `supabase/migrations/0001_initial_schema.sql` via Supabase SQL Editor or CLI.
2. **Market Data (server-side only)**: Set `MARKET_DATA_PROVIDER` (`twelve_data`, `oanda`, or `alpha_vantage`) and the matching API credentials.
3. **Optional Scheduled Sync**: Set `CRON_SECRET` to protect `POST /api/market-data/sync`.
4. **Optional AI Assistant (server-side only)**: Set `AI_PROVIDER` (`gemini` or `openai`) and `GEMINI_API_KEY` or `OPENAI_API_KEY`.

## Incomplete / Pending User-Credential Verification

- End-to-end live verification against a real Supabase project (auth signup/signin, RLS multi-user isolation tests against live Postgres).
- End-to-end live candle sync and historical backtest execution against a live Twelve Data / OANDA v20 / Alpha Vantage API key.
- Enabling live signal alerts (strictly remains gated until the two steps above are completed with real data and at least one verified backtest).
- Optional AI report generation against a real Gemini or OpenAI API key.

## Database Migrations

- `supabase/migrations/0001_initial_schema.sql` — 12 tables, triggers, constraints, indexes, and RLS policies.

## Known Issues

- External Google Fonts (`next/font/google`) fail in offline environments; resolved by using system UI / monospace font stacks so builds succeed offline cleanly.
- On Windows PowerShell with restricted script execution policy, invoke npm/npx via `npm.cmd` and `npx.cmd`.
- Automated tests cover engine logic and validation; live Supabase RLS isolation tests require a live Supabase instance to run.
- `vitest.config.ts` emits a minor future Vite ESM config warning (harmless; all tests run cleanly).

## Next Development Step

1. Configure `.env.local` with your Supabase project and chosen market data API key (`twelve_data` or `oanda`).
2. Run `supabase/migrations/0001_initial_schema.sql` on your Supabase database.
3. Start the app (`npm.cmd run dev`), create an account at `/auth`, sync genuine historical candles on `/chart-analysis`, and execute a real historical backtest on `/backtesting`.
4. Only after verifying real candles and historical backtests, link a verified backtest in `/alerts` to activate closed-candle strategy alerts.
