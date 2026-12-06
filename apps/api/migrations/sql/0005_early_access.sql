-- 0005_early_access: the pre-launch interest form (consent, attribution, referrals) and invite gating.
-- Additive only. Safe to run on a live database.
--
-- One row per email address. The API alone reads and writes it (RLS on, no policy, no grant): anon and
-- authenticated users can't see the list through PostgREST. The founder invites people by setting invited_at,
-- for example in the Supabase SQL editor:
--   update public.early_access_signups set invited_at = now(), cohort = 1 where email in ('a@x.in', 'b@y.in');
-- With INVITE_ONLY=1 the API then lets those addresses (and FOUNDER_EMAILS) use the app.
create table if not exists public.early_access_signups (
  id               uuid primary key default gen_random_uuid(),
  email            text not null unique check (email = lower(email) and char_length(email) between 3 and 254),
  name             text not null check (char_length(name) between 1 and 120),
  college          text not null check (char_length(college) between 1 and 160),
  grad_year        int not null check (grad_year between 1950 and 2100),
  main_goal        text not null check (main_goal in ('placements', 'semester_exams', 'new_skill', 'other')),
  target_month     date,
  open_to_call     boolean not null default false,
  -- Consent as given the first time: the box ticks and the exact words shown. Never overwritten by a resubmit.
  is_adult         boolean not null check (is_adult),
  consent_contact  boolean not null check (consent_contact),
  consent_text     text not null check (char_length(consent_text) <= 1000),
  consent_at       timestamptz not null,
  utm_source       text check (char_length(utm_source) <= 100),
  utm_medium       text check (char_length(utm_medium) <= 100),
  utm_campaign     text check (char_length(utm_campaign) <= 100),
  utm_content      text check (char_length(utm_content) <= 100),
  referral_code    text not null unique check (char_length(referral_code) between 6 and 16),
  referred_by_code text check (char_length(referred_by_code) <= 16),
  confirm_sent_at  timestamptz,
  confirmed_at     timestamptz,
  invited_at       timestamptz,
  cohort           int check (cohort > 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists early_access_signups_created_idx on public.early_access_signups (created_at desc);
create index if not exists early_access_signups_invited_idx
  on public.early_access_signups (email) where invited_at is not null;

drop trigger if exists early_access_signups_updated_at on public.early_access_signups;
create trigger early_access_signups_updated_at before update on public.early_access_signups
  for each row execute function public.set_updated_at();

alter table public.early_access_signups enable row level security;
revoke all on public.early_access_signups from anon;
revoke all on public.early_access_signups from authenticated;
