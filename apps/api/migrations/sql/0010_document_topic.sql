-- Which topic a source belongs to, chosen when it's added (or later in the Vault). `goal_id` stays the wider link:
-- picking a topic also sets its goal. Deleting the topic keeps the source and only clears the link.
-- Existing sources keep working with no topic; the learner can place them from the Vault.
alter table public.documents add column if not exists topic_id uuid;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'documents_topic_fk') then
    alter table public.documents add constraint documents_topic_fk
      foreign key (topic_id, user_id) references public.roadmap_topics(id, user_id) on delete set null (topic_id);
  end if;
end $$;
create index if not exists documents_topic_idx on public.documents (topic_id) where topic_id is not null;

-- Videos saved before titles were looked up: show their link instead of the "YouTube video" placeholder.
update public.documents set title = left(external_url, 300)
 where source_type = 'youtube' and title = 'YouTube video' and external_url is not null;
