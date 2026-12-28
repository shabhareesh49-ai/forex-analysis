-- =============================================================================
-- Initial Database Schema for Personal Forex & Gold Market Analysis Platform
-- Target: Supabase PostgreSQL
-- Rules: UUID PKs, user ownership, UTC timestamps, foreign keys, indexes, RLS
-- =============================================================================

create extension if not exists "pgcrypto";

-- Generic updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. User Profiles & Preferences
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  default_instrument text not null default 'EUR/USD'
    check (default_instrument in ('EUR/USD','GBP/USD','USD/JPY','AUD/USD','USD/CAD','USD/CHF','NZD/USD','XAU/USD')),
  default_timeframe text not null default '1h'
    check (default_timeframe in ('1m','5m','15m','30m','1h','4h','1d','1w')),
  timezone text not null default 'UTC',
  preferred_provider text not null default 'twelve_data'
    check (preferred_provider in ('twelve_data','oanda','alpha_vantage')),
  chart_settings jsonb not null default '{"showVolume":true,"showGrid":true,"defaultOverlays":["ema20","ema50"],"candleStyle":"hollow_off"}'::jsonb,
  risk_settings jsonb not null default '{"accountBalance":10000,"riskPerTradePct":1.0,"defaultStopLossPips":20,"defaultTakeProfitRR":2.0,"maxDailyRiskPct":3.0,"maxOpenPositions":3}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Automatically provision a profile row on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 2. User Watchlists
-- -----------------------------------------------------------------------------
create table if not exists public.watchlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null
    check (symbol in ('EUR/USD','GBP/USD','USD/JPY','AUD/USD','USD/CAD','USD/CHF','NZD/USD','XAU/USD')),
  display_order integer not null default 0,
  notes text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  unique (user_id, symbol)
);

-- Ensure columns exist if a pre-existing watchlists table lacked them
alter table public.watchlists
  add column if not exists display_order integer not null default 0;
alter table public.watchlists
  add column if not exists notes text not null default '';

create index if not exists idx_watchlists_user_order
  on public.watchlists (user_id, display_order);

-- -----------------------------------------------------------------------------
-- 3. Historical & Cached Market Candles (UTC normalized, no duplicates)
-- -----------------------------------------------------------------------------
create table if not exists public.market_candles (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('twelve_data','oanda','alpha_vantage')),
  symbol text not null
    check (symbol in ('EUR/USD','GBP/USD','USD/JPY','AUD/USD','USD/CAD','USD/CHF','NZD/USD','XAU/USD')),
  timeframe text not null
    check (timeframe in ('1m','5m','15m','30m','1h','4h','1d','1w')),
  open_time timestamptz not null,
  open numeric(18, 8) not null,
  high numeric(18, 8) not null,
  low numeric(18, 8) not null,
  close numeric(18, 8) not null,
  volume numeric(20, 4),
  is_closed boolean not null default true,
  data_freshness text not null default 'historical'
    check (data_freshness in ('realtime','delayed','historical','cached')),
  fetched_at timestamptz not null default timezone('utc', now()),
  constraint chk_candle_ohlc_valid check (high >= low and high >= open and high >= close and low <= open and low <= close),
  unique (provider, symbol, timeframe, open_time)
);

create index if not exists idx_market_candles_lookup
  on public.market_candles (provider, symbol, timeframe, open_time desc);

-- -----------------------------------------------------------------------------
-- 4. Market Data Provider Sync Log
-- -----------------------------------------------------------------------------
create table if not exists public.provider_sync_log (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('twelve_data','oanda','alpha_vantage')),
  symbol text not null,
  timeframe text not null,
  status text not null check (status in ('success','error','rate_limited','partial')),
  candles_fetched integer not null default 0,
  last_candle_time timestamptz,
  error_message text,
  rate_limit_remaining integer,
  synced_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_provider_sync_log_lookup
  on public.provider_sync_log (provider, symbol, timeframe, synced_at desc);

-- -----------------------------------------------------------------------------
-- 5. Strategies & Immutable Versions
-- -----------------------------------------------------------------------------
create table if not exists public.strategies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  current_version integer not null default 1 check (current_version >= 1),
  is_archived boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_strategies_user on public.strategies (user_id, updated_at desc);

drop trigger if exists trg_strategies_updated_at on public.strategies;
create trigger trg_strategies_updated_at
  before update on public.strategies
  for each row execute function public.set_updated_at();

create table if not exists public.strategy_versions (
  id uuid primary key default gen_random_uuid(),
  strategy_id uuid not null references public.strategies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  version_number integer not null check (version_number >= 1),
  timeframe text not null default '1h'
    check (timeframe in ('1m','5m','15m','30m','1h','4h','1d','1w')),
  direction_mode text not null default 'both'
    check (direction_mode in ('long','short','both')),
  allowed_sessions jsonb not null default '["london","new_york"]'::jsonb,
  indicators jsonb not null default '[]'::jsonb,
  entry_rules jsonb not null default '{"long":[],"short":[]}'::jsonb,
  exit_rules jsonb not null default '{"long":[],"short":[]}'::jsonb,
  risk_config jsonb not null default '{"stopLossMode":"atr_multiple","stopLossValue":1.5,"takeProfitMode":"risk_reward","takeProfitValue":2.0,"riskPerTradePct":1.0}'::jsonb,
  change_note text not null default 'Initial version',
  created_at timestamptz not null default timezone('utc', now()),
  unique (strategy_id, version_number)
);

create index if not exists idx_strategy_versions_strategy
  on public.strategy_versions (strategy_id, version_number desc);
create index if not exists idx_strategy_versions_user
  on public.strategy_versions (user_id);

-- -----------------------------------------------------------------------------
-- 6. Historical Backtest Runs & Trades
-- -----------------------------------------------------------------------------
create table if not exists public.backtest_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  strategy_id uuid references public.strategies(id) on delete set null,
  strategy_version_id uuid references public.strategy_versions(id) on delete set null,
  strategy_name_snapshot text not null,
  strategy_version_snapshot integer not null,
  symbol text not null
    check (symbol in ('EUR/USD','GBP/USD','USD/JPY','AUD/USD','USD/CAD','USD/CHF','NZD/USD','XAU/USD')),
  timeframe text not null
    check (timeframe in ('1m','5m','15m','30m','1h','4h','1d','1w')),
  provider text not null check (provider in ('twelve_data','oanda','alpha_vantage')),
  start_date timestamptz not null,
  end_date timestamptz not null,
  initial_capital numeric(18, 2) not null check (initial_capital > 0),
  risk_per_trade_pct numeric(8, 4) not null check (risk_per_trade_pct > 0 and risk_per_trade_pct <= 10),
  spread_pips numeric(10, 4) not null default 0 check (spread_pips >= 0),
  commission_per_lot numeric(10, 4) not null default 0 check (commission_per_lot >= 0),
  slippage_pips numeric(10, 4) not null default 0 check (slippage_pips >= 0),
  execution_assumption text not null default 'conservative_sl_first'
    check (execution_assumption in ('conservative_sl_first','next_bar_open')),
  candle_count integer not null default 0,
  missing_candle_warnings jsonb not null default '[]'::jsonb,
  metrics jsonb not null default '{}'::jsonb,
  equity_curve jsonb not null default '[]'::jsonb,
  monthly_returns jsonb not null default '[]'::jsonb,
  is_out_of_sample boolean not null default false,
  walk_forward_fold integer,
  status text not null default 'completed'
    check (status in ('running','completed','failed')),
  error_message text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_backtest_runs_user_created
  on public.backtest_runs (user_id, created_at desc);
create index if not exists idx_backtest_runs_strategy
  on public.backtest_runs (strategy_version_id);

create table if not exists public.backtest_trades (
  id uuid primary key default gen_random_uuid(),
  backtest_run_id uuid not null references public.backtest_runs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  direction text not null check (direction in ('long','short')),
  entry_time timestamptz not null,
  entry_price numeric(18, 8) not null,
  exit_time timestamptz not null,
  exit_price numeric(18, 8) not null,
  stop_loss numeric(18, 8) not null,
  take_profit numeric(18, 8) not null,
  position_size numeric(18, 6) not null,
  risk_amount numeric(18, 2) not null,
  pnl numeric(18, 2) not null,
  r_multiple numeric(10, 4) not null,
  exit_reason text not null check (exit_reason in ('stop_loss','take_profit','signal_exit','end_of_data','ambiguous_sl_first')),
  bars_held integer not null,
  entry_reason text not null,
  indicator_snapshot jsonb not null default '{}'::jsonb
);

create index if not exists idx_backtest_trades_run
  on public.backtest_trades (backtest_run_id, entry_time asc);
create index if not exists idx_backtest_trades_user
  on public.backtest_trades (user_id);

-- -----------------------------------------------------------------------------
-- 7. Trade Journal (Manual User Records)
-- -----------------------------------------------------------------------------
create table if not exists public.trade_journal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null
    check (symbol in ('EUR/USD','GBP/USD','USD/JPY','AUD/USD','USD/CAD','USD/CHF','NZD/USD','XAU/USD')),
  direction text not null check (direction in ('long','short')),
  timeframe text not null default '1h'
    check (timeframe in ('1m','5m','15m','30m','1h','4h','1d','1w')),
  strategy_id uuid references public.strategies(id) on delete set null,
  entry_time timestamptz not null,
  exit_time timestamptz,
  entry_price numeric(18, 8) not null check (entry_price > 0),
  exit_price numeric(18, 8) check (exit_price is null or exit_price > 0),
  stop_loss numeric(18, 8) not null check (stop_loss > 0),
  take_profit numeric(18, 8) not null check (take_profit > 0),
  position_size numeric(18, 6) not null check (position_size > 0),
  risk_amount numeric(18, 2) not null default 0 check (risk_amount >= 0),
  risk_pct numeric(8, 4) not null default 0 check (risk_pct >= 0),
  outcome text not null default 'open'
    check (outcome in ('open','win','loss','breakeven','cancelled')),
  pnl numeric(18, 2),
  r_multiple numeric(10, 4),
  notes text not null default '',
  tags text[] not null default '{}',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_trade_journal_user_entry
  on public.trade_journal (user_id, entry_time desc);

drop trigger if exists trg_trade_journal_updated_at on public.trade_journal;
create trigger trg_trade_journal_updated_at
  before update on public.trade_journal
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 8. Alert Configurations (Gated: cannot activate without verified backtest)
-- -----------------------------------------------------------------------------
create table if not exists public.alert_configs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  strategy_id uuid references public.strategies(id) on delete cascade,
  strategy_version_id uuid references public.strategy_versions(id) on delete cascade,
  name text not null,
  symbol text not null
    check (symbol in ('EUR/USD','GBP/USD','USD/JPY','AUD/USD','USD/CAD','USD/CHF','NZD/USD','XAU/USD')),
  timeframe text not null
    check (timeframe in ('1m','5m','15m','30m','1h','4h','1d','1w')),
  verified_backtest_id uuid references public.backtest_runs(id) on delete set null,
  require_closed_candle boolean not null default true,
  is_active boolean not null default false,
  last_evaluated_at timestamptz,
  last_status_note text not null default 'Inactive — requires verified market data and completed historical backtest',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint chk_alert_requires_backtest check (not is_active or verified_backtest_id is not null)
);

create index if not exists idx_alert_configs_user
  on public.alert_configs (user_id, created_at desc);

drop trigger if exists trg_alert_configs_updated_at on public.alert_configs;
create trigger trg_alert_configs_updated_at
  before update on public.alert_configs
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 9. Strategy-Generated Research Signal Events
-- -----------------------------------------------------------------------------
create table if not exists public.signal_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  alert_config_id uuid not null references public.alert_configs(id) on delete cascade,
  strategy_version_id uuid references public.strategy_versions(id) on delete set null,
  symbol text not null,
  timeframe text not null,
  provider text not null check (provider in ('twelve_data','oanda','alpha_vantage')),
  signal_type text not null
    check (signal_type in ('potential_bullish','potential_bearish','entry_met','stop_loss','take_profit','invalidation')),
  direction text not null check (direction in ('long','short')),
  candle_timestamp timestamptz not null,
  entry_reference numeric(18, 8) not null,
  stop_loss numeric(18, 8) not null,
  take_profit numeric(18, 8) not null,
  risk_reward numeric(8, 4) not null,
  strategy_version_number integer not null,
  indicator_values jsonb not null default '{}'::jsonb,
  reason text not null,
  status text not null default 'active'
    check (status in ('active','acknowledged','invalidated','expired')),
  created_at timestamptz not null default timezone('utc', now()),
  unique (alert_config_id, candle_timestamp, signal_type)
);

create index if not exists idx_signal_events_user_time
  on public.signal_events (user_id, candle_timestamp desc);

-- -----------------------------------------------------------------------------
-- 10. Analysis History (Deterministic Technical & Optional AI Reports)
-- -----------------------------------------------------------------------------
create table if not exists public.analysis_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null
    check (symbol in ('EUR/USD','GBP/USD','USD/JPY','AUD/USD','USD/CAD','USD/CHF','NZD/USD','XAU/USD')),
  timeframe text not null
    check (timeframe in ('1m','5m','15m','30m','1h','4h','1d','1w')),
  provider text not null,
  analysis_type text not null check (analysis_type in ('technical','ai_summary','backtest_review')),
  candle_count integer not null default 0,
  last_candle_time timestamptz,
  summary jsonb not null default '{}'::jsonb,
  ai_report text,
  ai_model text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_analysis_records_user_created
  on public.analysis_records (user_id, created_at desc);

-- =============================================================================
-- Row Level Security (RLS)
-- Users may strictly access only their own private records.
-- Shared candle cache is read-only for authenticated users; writes require
-- server-side service role key.
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.watchlists enable row level security;
alter table public.market_candles enable row level security;
alter table public.provider_sync_log enable row level security;
alter table public.strategies enable row level security;
alter table public.strategy_versions enable row level security;
alter table public.backtest_runs enable row level security;
alter table public.backtest_trades enable row level security;
alter table public.trade_journal enable row level security;
alter table public.alert_configs enable row level security;
alter table public.signal_events enable row level security;
alter table public.analysis_records enable row level security;

-- profiles
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- watchlists
drop policy if exists "watchlists_all_own" on public.watchlists;
create policy "watchlists_all_own" on public.watchlists
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- market_candles (read-only for authenticated users; service_role bypasses RLS for writes)
drop policy if exists "market_candles_select_auth" on public.market_candles;
create policy "market_candles_select_auth" on public.market_candles
  for select to authenticated using (true);

-- provider_sync_log (read-only for authenticated users; service_role writes)
drop policy if exists "provider_sync_log_select_auth" on public.provider_sync_log;
create policy "provider_sync_log_select_auth" on public.provider_sync_log
  for select to authenticated using (true);

-- strategies
drop policy if exists "strategies_all_own" on public.strategies;
create policy "strategies_all_own" on public.strategies
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- strategy_versions
drop policy if exists "strategy_versions_all_own" on public.strategy_versions;
create policy "strategy_versions_all_own" on public.strategy_versions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- backtest_runs
drop policy if exists "backtest_runs_all_own" on public.backtest_runs;
create policy "backtest_runs_all_own" on public.backtest_runs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- backtest_trades
drop policy if exists "backtest_trades_all_own" on public.backtest_trades;
create policy "backtest_trades_all_own" on public.backtest_trades
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- trade_journal
drop policy if exists "trade_journal_all_own" on public.trade_journal;
create policy "trade_journal_all_own" on public.trade_journal
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- alert_configs
drop policy if exists "alert_configs_all_own" on public.alert_configs;
create policy "alert_configs_all_own" on public.alert_configs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- signal_events
drop policy if exists "signal_events_all_own" on public.signal_events;
create policy "signal_events_all_own" on public.signal_events
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- analysis_records
drop policy if exists "analysis_records_all_own" on public.analysis_records;
create policy "analysis_records_all_own" on public.analysis_records
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
