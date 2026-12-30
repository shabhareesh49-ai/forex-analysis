-- =============================================================================
-- Migration 0002: Per-User Telegram & Email Alert Notifications
-- Safe & additive — preserves all existing rows.
-- =============================================================================

alter table public.profiles
  add column if not exists notification_settings jsonb not null default
    '{"emailEnabled":false,"telegramEnabled":false,"telegramChatId":"","includeAiSummary":false}'::jsonb;

alter table public.signal_events
  add column if not exists notified_email boolean not null default false;

alter table public.signal_events
  add column if not exists notified_telegram boolean not null default false;

alter table public.signal_events
  add column if not exists notification_error text;
