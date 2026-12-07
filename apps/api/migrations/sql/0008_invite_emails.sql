-- 0008_invite_emails: remember when each invited address got its "you're in" email, so it's sent once.
-- Additive only. Safe to run on a live database.
alter table public.early_access_signups add column if not exists invite_email_sent_at timestamptz;
create index if not exists early_access_signups_invite_due_idx
  on public.early_access_signups (invited_at) where invited_at is not null and invite_email_sent_at is null;
