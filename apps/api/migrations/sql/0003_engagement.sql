-- 0003_engagement: spaced review of missed quiz questions, daily study reminders, shareable progress cards.
-- Additive only. Safe to run on a live database.

-- ---------------------------------------------------------------------------------------------------------
-- Missed quiz questions become review cards. One card per (learner, question); a repeat miss reschedules it.
-- ---------------------------------------------------------------------------------------------------------
alter table public.flashcards drop constraint if exists flashcards_origin_check;
alter table public.flashcards add constraint flashcards_origin_check
  check (origin in ('user', 'generated', 'quiz_miss'));
alter table public.flashcards add column if not exists source_question_id uuid
  references public.questions(id) on delete set null;
create unique index if not exists flashcards_source_question_uidx
  on public.flashcards (user_id, source_question_id) where source_question_id is not null;

-- In-app reminder notifications.
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('document_ready', 'document_failed', 'roadmap_ready', 'export_ready', 'cards_due', 'streak',
                  'recommendation', 'system', 'reminder'));

-- ---------------------------------------------------------------------------------------------------------
-- Reminder delivery log: at most one reminder per learner per local day (the cron can run as often as it
-- likes). Server-only: RLS on, no policy, no grant.
-- ---------------------------------------------------------------------------------------------------------
create table if not exists public.reminder_deliveries (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  local_date  date not null,
  status      text not null check (status in ('sent', 'skipped', 'failed')),
  channel     text not null check (channel in ('email', 'in_app')),
  detail      text check (char_length(detail) <= 500),
  created_at  timestamptz not null default now(),
  primary key (user_id, local_date)
);
alter table public.reminder_deliveries enable row level security;

-- ---------------------------------------------------------------------------------------------------------
-- Share links: a learner publishes a read-only progress card for one goal. Anyone with the token can view
-- the card through the API (never through PostgREST: anon has no grant). Revoking keeps the row for audit.
-- ---------------------------------------------------------------------------------------------------------
create table if not exists public.share_links (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  goal_id     uuid not null references public.goals(id) on delete cascade,
  token       text not null unique check (char_length(token) between 16 and 64),
  show_name   boolean not null default true,
  view_count  int not null default 0,
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz
);
create unique index if not exists share_links_active_goal_uidx
  on public.share_links (user_id, goal_id) where revoked_at is null;
alter table public.share_links enable row level security;
drop policy if exists share_links_owner on public.share_links;
create policy share_links_owner on public.share_links for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.share_links to authenticated;
