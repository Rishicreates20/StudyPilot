-- Interactive study notes for an uploaded document: the document is split into sections; each section's notes
-- (key points, terms, values, traps, practice questions) are written by AI when the learner first opens it and
-- kept here. `progress` holds the learner's answers to the practice questions and the sections marked revised.
create table if not exists public.study_guides (
  document_id        uuid primary key,
  user_id            uuid not null references public.profiles(id) on delete cascade,
  outline            jsonb not null default '[]'::jsonb,
  sections           jsonb not null default '{}'::jsonb,
  progress           jsonb not null default '{}'::jsonb,
  source_chunk_count int  not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  foreign key (document_id, user_id) references public.documents(id, user_id) on delete cascade
);
create index if not exists study_guides_user_idx on public.study_guides (user_id);

drop trigger if exists study_guides_updated_at on public.study_guides;
create trigger study_guides_updated_at before update on public.study_guides
  for each row execute function public.set_updated_at();

alter table public.study_guides enable row level security;
drop policy if exists study_guides_owner on public.study_guides;
create policy study_guides_owner on public.study_guides for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.study_guides to authenticated;
