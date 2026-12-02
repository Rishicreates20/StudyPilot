-- StudyPilot blueprint v1.1: learning sources, video lectures and resource recommendations.
--
-- Canonical catalogue records (source_registry, learning_resources) are shared and readable by every signed-in
-- user, but only the backend (service role / table owner) can write them. Everything a learner does with a
-- resource (saves, playback progress, timestamp notes, feedback, recommendation events, topic mapping) is owned by
-- that learner and protected by owner RLS. Video engagement is stored apart from topic_mastery on purpose: nothing
-- in this file can change mastery.

-- The v1.0 per-user `resources` table was only a search cache; v1.1 replaces it with the shared catalogue.
drop table if exists public.resources;

-- ---------------------------------------------------------------------------------------------------------
-- Catalogue (shared, server-written)
-- ---------------------------------------------------------------------------------------------------------
create table public.source_registry (
  id                   uuid primary key default gen_random_uuid(),
  provider_code        text not null unique check (provider_code ~ '^[a-z0-9_]{2,40}$'),
  name                 text not null,
  source_type          text not null check (source_type in ('government_portal', 'university', 'publisher',
                                                            'education_platform', 'video_platform', 'other')),
  source_category      text not null default 'curated' check (source_category in ('official', 'curated', 'community')),
  official_domains     text[] not null default '{}',
  integration_method   text not null check (integration_method in ('youtube_api', 'curated_catalogue')),
  trust_tier           smallint not null default 2 check (trust_tier between 1 and 3),  -- 1 = official
  resource_types       text[] not null default '{}',
  languages            text[] not null default '{}',
  terms_url            text,
  default_usage_policy text not null default 'link_only'
                         check (default_usage_policy in ('link_only', 'embed_allowed', 'reuse_permitted')),
  default_licence      text,
  policy_notes         text,
  enabled              boolean not null default true,
  last_reviewed_at     timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create trigger source_registry_updated_at before update on public.source_registry
  for each row execute function public.set_updated_at();

create table public.learning_resources (
  id                  uuid primary key default gen_random_uuid(),
  source_id           uuid not null references public.source_registry(id) on delete restrict,
  external_id         text not null,
  resource_type       text not null check (resource_type in ('video', 'course', 'textbook', 'article', 'practice')),
  title               text not null check (char_length(title) between 1 and 500),
  description         text,
  canonical_url       text not null check (canonical_url ~ '^https://'),
  embed_url           text check (embed_url is null or embed_url ~ '^https://'),
  creator_name        text,
  creator_external_id text,
  creator_verified    boolean not null default false,
  duration_seconds    int check (duration_seconds is null or duration_seconds >= 0),
  language            text,                -- only when the provider states it; never guessed
  captions_available  boolean,             -- null = not verified
  level               text check (level is null or level in ('beginner', 'intermediate', 'advanced')),
  access_type         text not null default 'unknown' check (access_type in ('free', 'paid', 'sign_in', 'unknown')),
  licence             text,
  attribution         text,
  usage_policy        text not null default 'link_only'
                        check (usage_policy in ('link_only', 'embed_allowed', 'reuse_permitted')),
  thumbnail_url       text,
  published_at        timestamptz,
  metadata_json       jsonb not null default '{}'::jsonb,
  availability_status text not null default 'unknown'
                        check (availability_status in ('available', 'unavailable', 'unknown', 'suppressed', 'blocked')),
  last_checked_at     timestamptz,
  search_tsv          tsvector generated always as (
                        to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(description, '') || ' ' ||
                                              coalesce(creator_name, ''))) stored,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (source_id, external_id)
);
create index learning_resources_tsv_idx on public.learning_resources using gin (search_tsv);
create index learning_resources_checked_idx on public.learning_resources (last_checked_at nulls first)
  where availability_status in ('available', 'unknown');
create trigger learning_resources_updated_at before update on public.learning_resources
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------------------------------------
-- Learner-owned records
-- ---------------------------------------------------------------------------------------------------------
-- Topics are per-learner (each roadmap is generated for one user), so their resource mapping is too.
create table public.resource_topic_map (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null,
  topic_id           uuid not null,
  resource_id        uuid not null references public.learning_resources(id) on delete cascade,
  match_reason       text not null,
  relevance_score    numeric(5, 4) not null check (relevance_score between 0 and 1),
  syllabus_reference text,
  reviewed_by        uuid,
  reviewed_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (topic_id, resource_id),
  foreign key (topic_id, user_id) references public.roadmap_topics(id, user_id) on delete cascade
);
create index resource_topic_map_user_idx on public.resource_topic_map (user_id, topic_id);
create trigger resource_topic_map_updated_at before update on public.resource_topic_map
  for each row execute function public.set_updated_at();

create table public.user_resource_saves (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  resource_id     uuid not null references public.learning_resources(id) on delete cascade,
  collection_name text not null default 'Saved' check (char_length(collection_name) between 1 and 80),
  topic_id        uuid,
  reminder_at     timestamptz,
  saved_at        timestamptz not null default now(),
  unique (user_id, resource_id, collection_name),
  foreign key (topic_id, user_id) references public.roadmap_topics(id, user_id) on delete set null (topic_id)
);
create index user_resource_saves_user_idx on public.user_resource_saves (user_id, saved_at desc);

create table public.user_video_progress (
  user_id          uuid not null references public.profiles(id) on delete cascade,
  resource_id      uuid not null references public.learning_resources(id) on delete cascade,
  position_seconds int not null default 0 check (position_seconds >= 0),
  watched_seconds  int not null default 0 check (watched_seconds >= 0),
  last_opened_at   timestamptz not null default now(),
  last_event_at    timestamptz not null default now(),
  completed_at     timestamptz,
  player_provider  text not null check (player_provider in ('youtube_iframe', 'external')),
  primary key (user_id, resource_id)
);

create table public.resource_notes (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  resource_id      uuid not null references public.learning_resources(id) on delete cascade,
  topic_id         uuid,
  position_seconds int check (position_seconds is null or position_seconds >= 0),
  body             text not null check (char_length(body) between 1 and 4000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (topic_id, user_id) references public.roadmap_topics(id, user_id) on delete set null (topic_id)
);
create index resource_notes_user_resource_idx on public.resource_notes (user_id, resource_id, position_seconds);
create trigger resource_notes_updated_at before update on public.resource_notes
  for each row execute function public.set_updated_at();

create table public.user_resource_feedback (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  resource_id   uuid not null references public.learning_resources(id) on delete cascade,
  feedback_type text not null check (feedback_type in ('broken', 'irrelevant', 'low_quality', 'unsuitable',
                                                       'outdated', 'misleading', 'helpful')),
  reason        text check (char_length(reason) <= 1000),
  status        text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  reviewed_by   uuid,
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now()
);
-- One open report of each kind per learner per resource, so repeated taps don't stack.
create unique index user_resource_feedback_once_idx on public.user_resource_feedback (user_id, resource_id, feedback_type)
  where status = 'open';
create index user_resource_feedback_queue_idx on public.user_resource_feedback (status, created_at);

create table public.resource_recommendation_events (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  topic_id         uuid,
  resource_id      uuid not null references public.learning_resources(id) on delete cascade,
  request_id       uuid not null,
  rank_position    int not null check (rank_position >= 1),
  score            numeric(6, 5) not null,
  score_components jsonb not null,
  shown_at         timestamptz not null default now(),
  clicked_at       timestamptz,
  saved_at         timestamptz,
  foreign key (topic_id, user_id) references public.roadmap_topics(id, user_id) on delete set null (topic_id)
);
create index resource_reco_events_user_idx on public.resource_recommendation_events (user_id, resource_id, shown_at desc);

-- ---------------------------------------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------------------------------------
alter table public.source_registry enable row level security;
alter table public.learning_resources enable row level security;
create policy source_registry_read on public.source_registry for select to authenticated using (enabled);
create policy learning_resources_read on public.learning_resources for select to authenticated
  using (availability_status not in ('blocked', 'suppressed')
         and exists (select 1 from public.source_registry s where s.id = source_id and s.enabled));

do $$
declare t text;
begin
  foreach t in array array[
    'resource_topic_map', 'user_resource_saves', 'user_video_progress', 'resource_notes',
    'user_resource_feedback', 'resource_recommendation_events'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated '
      'using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || '_owner', t);
  end loop;
end $$;

grant select on public.source_registry, public.learning_resources to authenticated;
grant select, insert, update, delete on
  public.resource_topic_map, public.user_resource_saves, public.user_video_progress, public.resource_notes,
  public.resource_recommendation_events
  to authenticated;
-- Learners file and withdraw reports; only moderators (server side) change their status.
grant select, insert, delete on public.user_resource_feedback to authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- Seed: curated source registry (blueprint v1.1, section 03). Rights notes follow each provider's published terms;
-- re-check them before launch.
-- ---------------------------------------------------------------------------------------------------------
insert into public.source_registry
  (provider_code, name, source_type, source_category, official_domains, integration_method, trust_tier,
   resource_types, languages, terms_url, default_usage_policy, default_licence, policy_notes, last_reviewed_at)
values
  ('nptel', 'NPTEL', 'government_portal', 'official', '{nptel.ac.in,onlinecourses.nptel.ac.in}',
   'curated_catalogue', 1, '{course,video}', '{en,hi}', 'https://nptel.ac.in',
   'link_only', null, 'Prefer official course pages and official NPTEL channels. Link to enrolment and material.', now()),
  ('swayam', 'SWAYAM', 'government_portal', 'official', '{swayam.gov.in,onlinecourses.swayam2.ac.in}',
   'curated_catalogue', 1, '{course}', '{en,hi}', 'https://swayam.gov.in',
   'link_only', null, 'Catalogue official course pages and link out.', now()),
  ('ncert_epathshala', 'NCERT ePathshala', 'government_portal', 'official', '{epathshala.nic.in,ncert.nic.in}',
   'curated_catalogue', 1, '{textbook,video}', '{en,hi}', 'https://epathshala.nic.in',
   'link_only', null, 'Map by class, subject and chapter; keep chapter and edition metadata.', now()),
  ('khan_academy', 'Khan Academy', 'education_platform', 'official', '{khanacademy.org}',
   'curated_catalogue', 1, '{video,article,practice}', '{en,hi}', 'https://www.khanacademy.org/about/tos',
   'link_only', null, 'Confirm embed/link permission for each item.', now()),
  ('mit_ocw', 'MIT OpenCourseWare', 'university', 'official', '{ocw.mit.edu}',
   'curated_catalogue', 1, '{course,video,textbook}', '{en}', 'https://ocw.mit.edu/pages/privacy-and-terms-of-use/',
   'link_only', 'CC BY-NC-SA 4.0 (varies per asset)',
   'Non-commercial licence; some assets are All rights reserved. Link only inside a paid product.', now()),
  ('openstax', 'OpenStax', 'publisher', 'official', '{openstax.org}',
   'curated_catalogue', 1, '{textbook}', '{en}', 'https://openstax.org/license',
   'link_only', 'CC BY-NC-SA 4.0', 'Non-commercial share-alike; not cleared for reuse in a commercial service.', now()),
  ('freecodecamp', 'freeCodeCamp.org', 'education_platform', 'curated', '{freecodecamp.org,youtube.com}',
   'youtube_api', 2, '{video,course}', '{en}', 'https://www.freecodecamp.org/news/terms-of-service/',
   'embed_allowed', null, 'Non-profit coding curriculum; its YouTube videos play in the official player.', now()),
  ('youtube', 'YouTube', 'video_platform', 'community', '{youtube.com,youtu.be}',
   'youtube_api', 3, '{video}', '{en,hi,or}', 'https://developers.google.com/youtube/terms/developer-policies',
   'embed_allowed', null,
   'Discover via Data API; play only in the official IFrame player; never download, rehost or alter playback.', now());
