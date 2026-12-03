-- Durable usage counters for per-learner limits (AI generation, live video search) and shared provider budgets.
--
-- Serverless instances share no memory, so per-minute and per-day limits live here. Rows are keyed by bucket
-- ("ai:day", "video:day", ...), subject (a user id, or 'global') and the window's start time. Only the backend
-- reads or writes this table: RLS is on with no policies and the client roles get no grants.

create table if not exists public.usage_counters (
  bucket       text        not null,
  subject      text        not null,
  window_start timestamptz not null,
  count        integer     not null default 0,
  primary key (bucket, subject, window_start)
);

create index if not exists usage_counters_window_start_idx on public.usage_counters (window_start);

alter table public.usage_counters enable row level security;
revoke all on public.usage_counters from anon;
revoke all on public.usage_counters from authenticated;
