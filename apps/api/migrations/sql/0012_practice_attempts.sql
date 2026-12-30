-- 0012: coding practice. One row per submission a learner sends to the judge, so solved problems and the last
-- code they wrote follow them to another device. Additive only; safe on a live database and with the previous
-- API version (which never touches this table).
create table if not exists public.practice_attempts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  problem_slug  text not null check (char_length(problem_slug) between 1 and 80),
  language      text not null check (language in ('py', 'cpp', 'c')),
  verdict       text not null check (char_length(verdict) between 1 and 8),
  passed        int  not null check (passed >= 0),
  total         int  not null check (total > 0 and passed <= total),
  source        text not null check (octet_length(source) <= 65536),
  created_at    timestamptz not null default now()
);
create index if not exists practice_attempts_user_problem_idx
  on public.practice_attempts (user_id, problem_slug, created_at desc);

alter table public.practice_attempts enable row level security;
drop policy if exists practice_attempts_owner on public.practice_attempts;
create policy practice_attempts_owner on public.practice_attempts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, delete on public.practice_attempts to authenticated;
