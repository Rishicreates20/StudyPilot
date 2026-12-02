-- StudyPilot schema v1: tables, constraints, indexes, RLS policies and grants.
-- Portable: runs on Supabase and on plain PostgreSQL 15+ with pgvector (CI / docker-compose), where the
-- Supabase `auth` helpers and roles are stubbed if missing.

create extension if not exists pgcrypto;
create extension if not exists vector;

-- ---------------------------------------------------------------------------------------------------------
-- Supabase compatibility shims (no-ops on Supabase itself)
-- ---------------------------------------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end $$;

create schema if not exists auth;

do $$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'auth' and p.proname = 'uid'
  ) then
    execute $f$
      create function auth.uid() returns uuid language sql stable as $body$
        select coalesce(
          nullif(current_setting('request.jwt.claim.sub', true), ''),
          (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
        )::uuid
      $body$
    $f$;
  end if;
end $$;

grant usage on schema auth to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
-- Lets the API's database user switch into the RLS-enforced role per transaction.
do $$ begin execute format('grant authenticated to %I', current_user); exception when others then null; end $$;

create or replace function public.set_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------------------------------------
-- Identity / profile
-- ---------------------------------------------------------------------------------------------------------
create table public.profiles (
  id                 uuid primary key,                     -- = auth.users.id
  email              text,
  display_name       text check (char_length(display_name) <= 80),
  class_label        text check (char_length(class_label) <= 80),
  learning_level     text not null default 'beginner'
                       check (learning_level in ('beginner', 'intermediate', 'advanced')),
  preferred_language text not null default 'en' check (preferred_language in ('en', 'hi', 'or')),
  timezone           text not null default 'Asia/Kolkata',
  daily_minutes      int  not null default 30 check (daily_minutes between 5 and 600),
  theme              text not null default 'system' check (theme in ('light', 'dark', 'system')),
  avatar             text,
  plan_tier          text not null default 'free' check (plan_tier in ('free', 'pro', 'enterprise')),
  preferences        jsonb not null default '{}'::jsonb,   -- study prefs + reminder settings
  onboarding_completed_at timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Link to Supabase Auth when present: FK + auto-create a profile on sign-up.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'auth' and table_name = 'users') then
    alter table public.profiles
      add constraint profiles_auth_user_fk foreign key (id) references auth.users(id) on delete cascade;
    execute $f$
      create or replace function public.handle_new_auth_user() returns trigger
      language plpgsql security definer set search_path = public as $body$
      begin
        insert into public.profiles (id, email, display_name)
        values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'))
        on conflict (id) do nothing;
        return new;
      end $body$
    $f$;
    execute 'drop trigger if exists on_auth_user_created on auth.users';
    execute 'create trigger on_auth_user_created after insert on auth.users
             for each row execute function public.handle_new_auth_user()';
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------
-- Goals and versioned roadmaps
-- ---------------------------------------------------------------------------------------------------------
create table public.goals (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.profiles(id) on delete cascade,
  title              text not null check (char_length(title) between 1 and 200),
  description        text check (char_length(description) <= 4000),
  target_outcome     text check (char_length(target_outcome) <= 1000),
  current_level      text not null default 'beginner',
  exam_target        text check (char_length(exam_target) <= 200),
  target_date        date,
  daily_minutes      int not null default 30 check (daily_minutes between 5 and 600),
  preferred_language text not null default 'en' check (preferred_language in ('en', 'hi', 'or')),
  include_practice   boolean not null default true,
  status             text not null default 'active' check (status in ('active', 'paused', 'archived', 'completed')),
  active_roadmap_id  uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, user_id)
);
create index goals_user_status_idx on public.goals (user_id, status, updated_at desc);
create trigger goals_updated_at before update on public.goals for each row execute function public.set_updated_at();

create table public.roadmaps (
  id               uuid primary key default gen_random_uuid(),
  goal_id          uuid not null,
  user_id          uuid not null,
  version          int  not null check (version >= 1),
  status           text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  title            text not null,
  summary          text,
  total_minutes    int  not null default 0 check (total_minutes >= 0),
  origin           text not null default 'generated' check (origin in ('generated', 'user_edit')),
  parent_roadmap_id uuid references public.roadmaps(id) on delete set null,
  model_metadata   jsonb not null default '{}'::jsonb,
  generated_at     timestamptz not null default now(),
  activated_at     timestamptz,
  unique (goal_id, version),
  unique (id, user_id),
  foreign key (goal_id, user_id) references public.goals(id, user_id) on delete cascade
);
create unique index roadmaps_one_active_per_goal on public.roadmaps (goal_id) where status = 'active';
create index roadmaps_user_idx on public.roadmaps (user_id, goal_id, version desc);
alter table public.goals
  add constraint goals_active_roadmap_fk foreign key (active_roadmap_id) references public.roadmaps(id)
  on delete set null deferrable initially deferred;

create table public.roadmap_modules (
  id                uuid primary key default gen_random_uuid(),
  roadmap_id        uuid not null,
  user_id           uuid not null,
  title             text not null,
  description       text,
  position          int  not null check (position >= 1),
  estimated_minutes int  not null default 0 check (estimated_minutes >= 0),
  unique (roadmap_id, position),
  unique (id, user_id),
  foreign key (roadmap_id, user_id) references public.roadmaps(id, user_id) on delete cascade
);

create table public.roadmap_topics (
  id                uuid primary key default gen_random_uuid(),
  module_id         uuid not null,
  roadmap_id        uuid not null references public.roadmaps(id) on delete cascade,
  user_id           uuid not null,
  title             text not null,
  objective         text not null default '',
  difficulty        text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  position          int  not null check (position >= 1),
  estimated_minutes int  not null default 30 check (estimated_minutes between 1 and 1440),
  prerequisites     uuid[] not null default '{}',
  milestone         text,
  status            text not null default 'upcoming' check (status in ('upcoming', 'active', 'completed')),
  started_at        timestamptz,
  completed_at      timestamptz,
  unique (module_id, position),
  unique (id, user_id),
  foreign key (module_id, user_id) references public.roadmap_modules(id, user_id) on delete cascade
);
create index roadmap_topics_roadmap_idx on public.roadmap_topics (roadmap_id);
create index roadmap_topics_user_status_idx on public.roadmap_topics (user_id, status);

-- ---------------------------------------------------------------------------------------------------------
-- Lessons and study sessions
-- ---------------------------------------------------------------------------------------------------------
create table public.lessons (
  id                  uuid primary key default gen_random_uuid(),
  topic_id            uuid not null,
  user_id             uuid not null,
  version             int  not null check (version >= 1),
  mode                text not null default 'standard' check (mode in ('simpler', 'standard', 'deep_dive')),
  language            text not null default 'en' check (language in ('en', 'hi', 'or')),
  content             jsonb not null,
  source_document_ids uuid[] not null default '{}',
  model_metadata      jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now(),
  unique (topic_id, mode, language, version),
  foreign key (topic_id, user_id) references public.roadmap_topics(id, user_id) on delete cascade
);
create index lessons_topic_idx on public.lessons (topic_id, mode, language, version desc);

create table public.study_sessions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  topic_id         uuid references public.roadmap_topics(id) on delete set null,
  goal_id          uuid references public.goals(id) on delete set null,
  activity_type    text not null check (activity_type in ('lesson', 'quiz', 'flashcards', 'reading', 'tutor', 'other')),
  started_at       timestamptz not null,
  ended_at         timestamptz not null,
  duration_seconds int generated always as (greatest(0, extract(epoch from (ended_at - started_at))::int)) stored,
  created_at       timestamptz not null default now(),
  check (ended_at >= started_at),
  check (ended_at - started_at <= interval '12 hours')
);
create index study_sessions_user_time_idx on public.study_sessions (user_id, started_at desc);

-- ---------------------------------------------------------------------------------------------------------
-- Documents (study sources) and vector chunks
-- ---------------------------------------------------------------------------------------------------------
create table public.documents (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  goal_id         uuid references public.goals(id) on delete set null,
  kind            text not null check (kind in ('note', 'video', 'link', 'assignment')),
  source_type     text not null check (source_type in ('pdf', 'docx', 'image', 'text', 'markdown', 'youtube', 'url')),
  title           text not null check (char_length(title) between 1 and 300),
  filename        text,
  mime_type       text,
  size_bytes      bigint check (size_bytes >= 0),
  storage_path    text,
  external_url    text,
  due_date        date,
  assignment_done boolean not null default false,
  language        text check (language in ('en', 'hi', 'or')),
  status          text not null default 'uploaded'
                    check (status in ('awaiting_upload', 'uploaded', 'queued', 'processing', 'ready', 'partial', 'failed')),
  failure_code    text,
  failure_message text,
  page_count      int,
  chunk_count     int not null default 0,
  metadata        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, user_id)
);
create index documents_user_kind_idx on public.documents (user_id, kind, created_at desc);
create index documents_user_status_idx on public.documents (user_id, status);
create trigger documents_updated_at before update on public.documents
  for each row execute function public.set_updated_at();

create table public.document_chunks (
  id              uuid primary key default gen_random_uuid(),
  document_id     uuid not null,
  user_id         uuid not null,
  chunk_index     int  not null check (chunk_index >= 0),
  page_number     int,
  section         text,
  char_start      int,
  char_end        int,
  content         text not null,
  token_count     int  not null check (token_count >= 0),
  embedding       vector(1536),
  embedding_model text,
  content_tsv     tsvector generated always as (to_tsvector('simple', content)) stored,
  metadata        jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  unique (document_id, chunk_index),
  foreign key (document_id, user_id) references public.documents(id, user_id) on delete cascade
);
create index document_chunks_user_doc_idx on public.document_chunks (user_id, document_id);
create index document_chunks_embedding_idx on public.document_chunks using hnsw (embedding vector_cosine_ops);
create index document_chunks_tsv_idx on public.document_chunks using gin (content_tsv);

-- ---------------------------------------------------------------------------------------------------------
-- Assessments. Answer keys live in a separate table that end users can never read (no RLS policy, no grant).
-- ---------------------------------------------------------------------------------------------------------
create table public.assessments (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles(id) on delete cascade,
  topic_id       uuid references public.roadmap_topics(id) on delete set null,
  goal_id        uuid references public.goals(id) on delete set null,
  version        int  not null default 1,
  title          text not null,
  difficulty     text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard', 'mixed')),
  question_count int  not null check (question_count between 1 and 50),
  language       text not null default 'en' check (language in ('en', 'hi', 'or')),
  status         text not null default 'ready' check (status in ('ready', 'archived')),
  source_document_ids uuid[] not null default '{}',
  model_metadata jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now(),
  unique (id, user_id)
);
create index assessments_user_topic_idx on public.assessments (user_id, topic_id, created_at desc);

create table public.questions (
  id            uuid primary key default gen_random_uuid(),
  assessment_id uuid not null,
  user_id       uuid not null,
  position      int  not null check (position >= 1),
  type          text not null check (type in ('mcq', 'true_false', 'short_answer')),
  prompt        text not null,
  options       jsonb not null default '[]'::jsonb,       -- [{"id": "a", "text": "..."}]; no correctness data
  concept_tags  text[] not null default '{}',
  points        numeric(5,2) not null default 1 check (points > 0),
  unique (assessment_id, position),
  unique (id, user_id),
  foreign key (assessment_id, user_id) references public.assessments(id, user_id) on delete cascade
);

create table public.question_answer_keys (
  question_id uuid primary key references public.questions(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  answer_key  jsonb not null,   -- {"option_id": "b"} | {"value": true} | {"accepted_answers": [...], "rubric": "..."}
  explanation text not null
);

create table public.quiz_attempts (
  id              uuid primary key default gen_random_uuid(),
  assessment_id   uuid not null,
  user_id         uuid not null,
  status          text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'abandoned')),
  score           numeric(5,2) check (score between 0 and 100),
  points_awarded  numeric(7,2),
  points_possible numeric(7,2),
  started_at      timestamptz not null default now(),
  submitted_at    timestamptz,
  feedback        jsonb not null default '{}'::jsonb,
  unique (id, user_id),
  foreign key (assessment_id, user_id) references public.assessments(id, user_id) on delete cascade,
  check ((status = 'submitted') = (submitted_at is not null))
);
create index quiz_attempts_user_idx on public.quiz_attempts (user_id, submitted_at desc);

create table public.answer_responses (
  id            uuid primary key default gen_random_uuid(),
  attempt_id    uuid not null,
  question_id   uuid not null references public.questions(id) on delete cascade,
  user_id       uuid not null,
  response      jsonb not null,
  is_correct    boolean,
  score_awarded numeric(5,2) not null default 0 check (score_awarded >= 0),
  feedback      text,
  answered_at   timestamptz not null default now(),
  unique (attempt_id, question_id),
  foreign key (attempt_id, user_id) references public.quiz_attempts(id, user_id) on delete cascade
);

-- Submitted attempts and their responses are immutable.
create or replace function public.lock_submitted_attempts() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.status = 'submitted' then
    raise exception 'quiz attempt % is already submitted', old.id using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger quiz_attempts_immutable before update on public.quiz_attempts
  for each row execute function public.lock_submitted_attempts();

-- ---------------------------------------------------------------------------------------------------------
-- Mastery and recommendations
-- ---------------------------------------------------------------------------------------------------------
create table public.topic_mastery (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null,
  topic_id       uuid not null,
  mastery_score  numeric(5,2) not null default 0 check (mastery_score between 0 and 100),
  band           text not null check (band in ('mastered', 'competent', 'developing', 'not-assessed')),
  confidence     numeric(4,3) not null default 0 check (confidence between 0 and 1),
  questions_answered int not null default 0,
  evidence       jsonb not null default '{}'::jsonb,
  method_version text not null,
  updated_at     timestamptz not null default now(),
  unique (user_id, topic_id),
  foreign key (topic_id, user_id) references public.roadmap_topics(id, user_id) on delete cascade
);

create table public.recommendations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  goal_id    uuid references public.goals(id) on delete cascade,
  topic_id   uuid references public.roadmap_topics(id) on delete cascade,
  action     text not null check (action in ('revise_topic', 'take_quiz', 'review_flashcards', 'start_topic',
                                             'continue_topic', 'goal_complete', 'generate_roadmap')),
  reason     text not null,
  evidence   jsonb not null default '{}'::jsonb,
  status     text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed', 'superseded', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recommendations_user_idx on public.recommendations (user_id, status, created_at desc);
create trigger recommendations_updated_at before update on public.recommendations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------------------------------------
-- Flashcards (FSRS / SM-2 state on the card, append-only review log)
-- ---------------------------------------------------------------------------------------------------------
create table public.flashcards (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  topic_id         uuid references public.roadmap_topics(id) on delete set null,
  document_id      uuid references public.documents(id) on delete set null,
  deck             text not null default 'General' check (char_length(deck) <= 120),
  front            text not null check (char_length(front) between 1 and 2000),
  back             text not null check (char_length(back) between 1 and 4000),
  language         text not null default 'en' check (language in ('en', 'hi', 'or')),
  origin           text not null default 'user' check (origin in ('user', 'generated')),
  state            text not null default 'new' check (state in ('new', 'learning', 'review', 'relearning')),
  due_at           timestamptz not null default now(),
  interval_days    numeric(8,3) not null default 0 check (interval_days >= 0),
  stability        double precision,
  difficulty       double precision,
  ease_factor      numeric(4,2) not null default 2.50,
  repetitions      int not null default 0,
  lapses           int not null default 0,
  last_reviewed_at timestamptz,
  suspended        boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, user_id)
);
create index flashcards_due_idx on public.flashcards (user_id, due_at) where suspended = false;
create trigger flashcards_updated_at before update on public.flashcards
  for each row execute function public.set_updated_at();

create table public.flashcard_reviews (
  id                  uuid primary key default gen_random_uuid(),
  flashcard_id        uuid not null,
  user_id             uuid not null,
  rating              text not null check (rating in ('again', 'hard', 'good', 'easy')),
  scheduler           text not null check (scheduler in ('fsrs', 'sm2')),
  reviewed_at         timestamptz not null default now(),
  prev_interval_days  numeric(8,3) not null,
  interval_days       numeric(8,3) not null,
  due_at              timestamptz not null,
  state_before        jsonb not null,
  state_after         jsonb not null,
  foreign key (flashcard_id, user_id) references public.flashcards(id, user_id) on delete cascade
);
create index flashcard_reviews_user_idx on public.flashcard_reviews (user_id, reviewed_at desc);

-- ---------------------------------------------------------------------------------------------------------
-- Resources, exports, jobs, notifications
-- ---------------------------------------------------------------------------------------------------------
create table public.resources (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  topic_id         uuid references public.roadmap_topics(id) on delete cascade,
  provider         text not null check (provider in ('youtube')),
  external_id      text not null,
  title            text not null,
  url              text not null,
  channel_title    text,
  language         text,
  duration_seconds int,
  thumbnail_url    text,
  metadata         jsonb not null default '{}'::jsonb,
  last_checked_at  timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  unique (user_id, topic_id, provider, external_id)
);

create table public.jobs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  job_type      text not null check (job_type in ('document_ingest', 'roadmap_generate', 'export_generate',
                                                  'storage_cleanup')),
  status        text not null default 'queued'
                  check (status in ('queued', 'running', 'completed', 'failed', 'dead', 'cancelled')),
  stage         text,
  progress      int not null default 0 check (progress between 0 and 100),
  payload       jsonb not null default '{}'::jsonb,
  result        jsonb,
  error_code    text,
  error_message text,
  retryable     boolean not null default false,
  attempts      int not null default 0,
  max_attempts  int not null default 3,
  run_after     timestamptz not null default now(),
  locked_at     timestamptz,
  locked_by     text,
  dedupe_key    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  finished_at   timestamptz
);
create unique index jobs_dedupe_idx on public.jobs (user_id, dedupe_key)
  where dedupe_key is not null and status in ('queued', 'running');
create index jobs_queue_idx on public.jobs (run_after) where status = 'queued';
create index jobs_user_idx on public.jobs (user_id, created_at desc);
create trigger jobs_updated_at before update on public.jobs for each row execute function public.set_updated_at();

create table public.exports (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  export_type  text not null check (export_type in ('roadmap', 'lesson_notes', 'revision_sheet', 'cheat_sheet',
                                                    'flashcards', 'data_export')),
  format       text not null check (format in ('pdf', 'markdown', 'json', 'csv')),
  params       jsonb not null default '{}'::jsonb,
  status       text not null default 'queued' check (status in ('queued', 'rendering', 'completed', 'failed')),
  storage_path text,
  filename     text,
  size_bytes   bigint,
  error_code   text,
  job_id       uuid references public.jobs(id) on delete set null,
  created_at   timestamptz not null default now(),
  completed_at timestamptz
);
create index exports_user_idx on public.exports (user_id, created_at desc);

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null check (kind in ('document_ready', 'document_failed', 'roadmap_ready', 'export_ready',
                                           'cards_due', 'streak', 'recommendation', 'system')),
  title      text not null,
  body       text,
  data       jsonb not null default '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------------------------------------
-- Idempotency, AI usage, audit and prompt-injection logs
-- ---------------------------------------------------------------------------------------------------------
create table public.idempotency_keys (
  user_id       uuid not null references public.profiles(id) on delete cascade,
  key           text not null check (char_length(key) between 8 and 128),
  endpoint      text not null,
  request_hash  text not null,
  status_code   int,
  response      jsonb,
  created_at    timestamptz not null default now(),
  primary key (user_id, endpoint, key)
);

create table public.ai_generations (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid references public.profiles(id) on delete set null,
  workflow         text not null,
  provider         text not null,
  model            text not null,
  prompt_version   text not null,
  input_tokens     int,
  output_tokens    int,
  latency_ms       int,
  success          boolean not null,
  repair_attempts  int not null default 0,
  error_code       text,
  correlation_id   text,
  created_at       timestamptz not null default now()
);
create index ai_generations_user_idx on public.ai_generations (user_id, created_at desc);

create table public.audit_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.profiles(id) on delete set null,
  action_type text not null,
  ip_address  text,
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create table public.prompt_injection_logs (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid references public.profiles(id) on delete set null,
  source           text not null,           -- 'document', 'ask', 'goal', ...
  source_id        uuid,
  input_excerpt    text not null,
  detected_pattern text not null,
  action_taken     text not null check (action_taken in ('blocked', 'flagged')),
  created_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------------------
-- Row Level Security. Every table is RLS-enabled. User tables get an owner policy; internal tables
-- (answer keys, logs, idempotency) get none, so only the backend's privileged connection can touch them.
-- ---------------------------------------------------------------------------------------------------------
alter table public.profiles enable row level security;
create policy profiles_owner on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array[
    'goals', 'roadmaps', 'roadmap_modules', 'roadmap_topics', 'lessons', 'study_sessions', 'documents',
    'document_chunks', 'assessments', 'questions', 'quiz_attempts', 'answer_responses', 'topic_mastery',
    'recommendations', 'flashcards', 'flashcard_reviews', 'resources', 'jobs', 'exports', 'notifications'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated '
      'using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || '_owner', t);
  end loop;

  foreach t in array array[
    'question_answer_keys', 'idempotency_keys', 'ai_generations', 'audit_logs', 'prompt_injection_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Grants: nothing for anon; authenticated gets DML on user tables only (RLS narrows to own rows).
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.profiles, public.goals, public.roadmaps, public.roadmap_modules, public.roadmap_topics, public.lessons,
  public.study_sessions, public.documents, public.document_chunks, public.assessments, public.questions,
  public.quiz_attempts, public.answer_responses, public.topic_mastery, public.recommendations, public.flashcards,
  public.flashcard_reviews, public.resources, public.jobs, public.exports, public.notifications
  to authenticated;
-- Review history is append-only for end users.
revoke update, delete on public.flashcard_reviews from authenticated;

-- Private storage buckets (Supabase only).
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('documents', 'documents', false, 26214400), ('exports', 'exports', false, 52428800)
    on conflict (id) do nothing;
  end if;
end $$;
