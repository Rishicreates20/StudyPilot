-- Today's lessons: the learner's own plan for a day, one row per roadmap topic. Rows are seeded from the
-- learner's usual pace ('auto') and the learner adds more with "+" ('added') or removes them. The API reads the
-- last two weeks of these rows to learn how many lessons a day this learner takes on.
create table if not exists public.today_lessons (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  plan_date  date not null,
  topic_id   uuid not null,
  goal_id    uuid not null,
  position   int  not null check (position >= 0),
  source     text not null default 'added' check (source in ('auto', 'added')),
  added_at   timestamptz not null default now(),
  primary key (user_id, plan_date, topic_id),
  foreign key (topic_id, user_id) references public.roadmap_topics(id, user_id) on delete cascade,
  foreign key (goal_id, user_id) references public.goals(id, user_id) on delete cascade
);
create index if not exists today_lessons_user_date_idx on public.today_lessons (user_id, plan_date desc);

alter table public.today_lessons enable row level security;
drop policy if exists today_lessons_owner on public.today_lessons;
create policy today_lessons_owner on public.today_lessons for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.today_lessons to authenticated;
