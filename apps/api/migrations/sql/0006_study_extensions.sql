-- 0006_study_extensions: blueprint v1.1 P2/P3 items.
--   * Personal learning playlists (ordered lectures, reading, practice, lessons, quizzes and revision tasks)
--   * Syllabus and exam mapping (built-in outlines + learner-pasted syllabi, topic <-> unit overrides)
--   * Study groups and mentor sharing (invite codes, roles, read-only shares of roadmaps and playlists)
-- Low-bandwidth mode is a profile preference (profiles.preferences jsonb) and needs no schema.
-- Additive only. Safe to run on a live database.

-- ---------------------------------------------------------------------------------------------------------
-- Playlists (learner-owned, owner RLS)
-- ---------------------------------------------------------------------------------------------------------
create table if not exists public.playlists (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120),
  description text check (char_length(description) <= 1000),
  goal_id     uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, user_id),
  foreign key (goal_id, user_id) references public.goals(id, user_id) on delete set null (goal_id)
);
create index if not exists playlists_user_idx on public.playlists (user_id, updated_at desc);
drop trigger if exists playlists_updated_at on public.playlists;
create trigger playlists_updated_at before update on public.playlists
  for each row execute function public.set_updated_at();

-- kind: resource = a catalogue lecture/reading/practice item; lesson/quiz/revision = a step on one of the
-- learner's roadmap topics; task = free text ("Solve 10 array problems"). The title is a snapshot so an item
-- still reads sensibly if its resource or topic goes away.
create table if not exists public.playlist_items (
  id          uuid primary key default gen_random_uuid(),
  playlist_id uuid not null,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  position    int  not null check (position >= 0),
  kind        text not null check (kind in ('resource', 'lesson', 'quiz', 'revision', 'task')),
  resource_id uuid references public.learning_resources(id) on delete set null,
  topic_id    uuid,
  title       text not null check (char_length(title) between 1 and 300),
  note        text check (char_length(note) <= 1000),
  minutes     int check (minutes is null or minutes between 1 and 1440),
  done_at     timestamptz,
  created_at  timestamptz not null default now(),
  foreign key (playlist_id, user_id) references public.playlists(id, user_id) on delete cascade,
  foreign key (topic_id, user_id) references public.roadmap_topics(id, user_id) on delete set null (topic_id)
);
create index if not exists playlist_items_playlist_idx on public.playlist_items (playlist_id, position);

-- ---------------------------------------------------------------------------------------------------------
-- Syllabi. user_id null = built-in outline readable by everyone; otherwise private to its author.
-- ---------------------------------------------------------------------------------------------------------
create table if not exists public.syllabi (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.profiles(id) on delete cascade,
  code        text unique check (code is null or code ~ '^[a-z0-9-]{3,60}$'),
  title       text not null check (char_length(title) between 1 and 160),
  exam        text check (char_length(exam) <= 160),
  kind        text not null default 'custom' check (kind in ('exam', 'board', 'university', 'custom')),
  source_note text check (char_length(source_note) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists syllabi_user_idx on public.syllabi (user_id, created_at desc);
drop trigger if exists syllabi_updated_at on public.syllabi;
create trigger syllabi_updated_at before update on public.syllabi
  for each row execute function public.set_updated_at();

create table if not exists public.syllabus_units (
  id          uuid primary key default gen_random_uuid(),
  syllabus_id uuid not null references public.syllabi(id) on delete cascade,
  user_id     uuid references public.profiles(id) on delete cascade,  -- mirrors syllabi.user_id for RLS
  position    int  not null check (position >= 0),
  code        text check (char_length(code) <= 40),
  title       text not null check (char_length(title) between 1 and 300),
  keywords    text[] not null default '{}',
  unique (syllabus_id, position)
);

alter table public.goals add column if not exists syllabus_id uuid references public.syllabi(id) on delete set null;

-- Only learner overrides are stored: automatic matches are recomputed on read, so they follow roadmap edits.
-- 'manual' adds a topic to a unit; 'rejected' hides an automatic match.
create table if not exists public.syllabus_topic_overrides (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  unit_id    uuid not null references public.syllabus_units(id) on delete cascade,
  topic_id   uuid not null,
  method     text not null check (method in ('manual', 'rejected')),
  created_at timestamptz not null default now(),
  primary key (user_id, unit_id, topic_id),
  foreign key (topic_id, user_id) references public.roadmap_topics(id, user_id) on delete cascade
);

-- Roadmaps copied from a study-group share.
alter table public.roadmaps drop constraint if exists roadmaps_origin_check;
alter table public.roadmaps add constraint roadmaps_origin_check
  check (origin in ('generated', 'user_edit', 'shared_copy'));

-- ---------------------------------------------------------------------------------------------------------
-- Study groups. Cross-learner reads go through the API (service role) with explicit membership checks, so
-- these tables have RLS on and no policy or grant: nothing is reachable through PostgREST.
-- ---------------------------------------------------------------------------------------------------------
create table if not exists public.study_groups (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references public.profiles(id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 80),
  description  text check (char_length(description) <= 500),
  invite_code  text not null unique check (invite_code ~ '^[A-Z2-9]{8}$'),
  invites_open boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
drop trigger if exists study_groups_updated_at on public.study_groups;
create trigger study_groups_updated_at before update on public.study_groups
  for each row execute function public.set_updated_at();

create table if not exists public.study_group_members (
  group_id  uuid not null references public.study_groups(id) on delete cascade,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  role      text not null check (role in ('owner', 'mentor', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists study_group_members_user_idx on public.study_group_members (user_id);
create unique index if not exists study_group_one_owner on public.study_group_members (group_id) where role = 'owner';

create table if not exists public.study_group_shares (
  id            uuid primary key default gen_random_uuid(),
  group_id      uuid not null references public.study_groups(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  kind          text not null check (kind in ('roadmap', 'playlist')),
  goal_id       uuid references public.goals(id) on delete cascade,
  playlist_id   uuid references public.playlists(id) on delete cascade,
  show_progress boolean not null default true,
  allow_copy    boolean not null default true,
  note          text check (char_length(note) <= 500),
  created_at    timestamptz not null default now(),
  check ((kind = 'roadmap' and goal_id is not null and playlist_id is null)
      or (kind = 'playlist' and playlist_id is not null and goal_id is null))
);
create unique index if not exists study_group_shares_goal_uidx on public.study_group_shares (group_id, goal_id)
  where goal_id is not null;
create unique index if not exists study_group_shares_playlist_uidx on public.study_group_shares (group_id, playlist_id)
  where playlist_id is not null;
create index if not exists study_group_shares_group_idx on public.study_group_shares (group_id, created_at desc);

-- ---------------------------------------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['playlists', 'playlist_items', 'syllabus_topic_overrides'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_owner', t);
    execute format(
      'create policy %I on public.%I for all to authenticated '
      'using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || '_owner', t);
  end loop;
end $$;
grant select, insert, update, delete on public.playlists, public.playlist_items,
  public.syllabus_topic_overrides to authenticated;

alter table public.syllabi enable row level security;
alter table public.syllabus_units enable row level security;
drop policy if exists syllabi_read on public.syllabi;
create policy syllabi_read on public.syllabi for select to authenticated
  using (user_id is null or user_id = (select auth.uid()));
drop policy if exists syllabi_write on public.syllabi;
create policy syllabi_write on public.syllabi for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists syllabus_units_read on public.syllabus_units;
create policy syllabus_units_read on public.syllabus_units for select to authenticated
  using (user_id is null or user_id = (select auth.uid()));
drop policy if exists syllabus_units_write on public.syllabus_units;
create policy syllabus_units_write on public.syllabus_units for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.syllabi, public.syllabus_units to authenticated;

alter table public.study_groups enable row level security;
alter table public.study_group_members enable row level security;
alter table public.study_group_shares enable row level security;

-- ---------------------------------------------------------------------------------------------------------
-- Built-in syllabus outlines. Chapter lists follow the NCERT textbooks and the GATE CS information brochure;
-- boards revise these, so each one says to check the current official syllabus.
-- ---------------------------------------------------------------------------------------------------------
do $$
declare
  sid uuid;
  outline record;
  i int;
begin
  for outline in
    select * from (values
      ('cbse-10-maths', 'CBSE Class 10 Mathematics', 'CBSE Class 10', 'board',
       'Chapter list from the NCERT Class 10 Mathematics textbook (rationalised edition). Check the current CBSE syllabus for deletions and marks.',
       array['Real Numbers', 'Polynomials', 'Pair of Linear Equations in Two Variables', 'Quadratic Equations',
             'Arithmetic Progressions', 'Triangles', 'Coordinate Geometry', 'Introduction to Trigonometry',
             'Some Applications of Trigonometry', 'Circles', 'Areas Related to Circles',
             'Surface Areas and Volumes', 'Statistics', 'Probability']),
      ('cbse-12-physics', 'CBSE Class 12 Physics', 'CBSE Class 12', 'board',
       'Chapter list from the NCERT Class 12 Physics textbooks (Parts I and II). Check the current CBSE syllabus for deletions and marks.',
       array['Electric Charges and Fields', 'Electrostatic Potential and Capacitance', 'Current Electricity',
             'Moving Charges and Magnetism', 'Magnetism and Matter', 'Electromagnetic Induction',
             'Alternating Current', 'Electromagnetic Waves', 'Ray Optics and Optical Instruments', 'Wave Optics',
             'Dual Nature of Radiation and Matter', 'Atoms', 'Nuclei', 'Semiconductor Electronics']),
      ('gate-cs', 'GATE Computer Science and Information Technology', 'GATE CS', 'exam',
       'Subject areas from the GATE CS/IT syllabus. Check the current information brochure for the detailed topic list.',
       array['Engineering Mathematics', 'Digital Logic', 'Computer Organization and Architecture',
             'Programming and Data Structures', 'Algorithms', 'Theory of Computation', 'Compiler Design',
             'Operating System', 'Databases', 'Computer Networks'])
    ) as v(code, title, exam, kind, note, units)
  loop
    if exists (select 1 from public.syllabi where code = outline.code) then
      continue;
    end if;
    insert into public.syllabi (code, title, exam, kind, source_note)
      values (outline.code, outline.title, outline.exam, outline.kind, outline.note) returning id into sid;
    for i in 1 .. array_length(outline.units, 1) loop
      insert into public.syllabus_units (syllabus_id, position, code, title)
        values (sid, i - 1, case when outline.kind = 'exam' then 'Section ' || i else 'Ch ' || i end,
                outline.units[i]);
    end loop;
  end loop;
end $$;

-- Sub-topic keywords help automatic matching against roadmap topic titles.
update public.syllabus_units u set keywords = k.words
from public.syllabi s,
  (values
    ('cbse-12-physics', 'Electric Charges and Fields', array['coulomb''s law', 'electric field', 'electric dipole', 'gauss''s law', 'electric flux']),
    ('cbse-12-physics', 'Electrostatic Potential and Capacitance', array['electric potential', 'equipotential surfaces', 'capacitor', 'capacitance', 'dielectric']),
    ('cbse-12-physics', 'Current Electricity', array['ohm''s law', 'resistivity', 'drift velocity', 'kirchhoff''s rules', 'wheatstone bridge', 'emf', 'internal resistance']),
    ('cbse-12-physics', 'Moving Charges and Magnetism', array['biot-savart law', 'ampere''s circuital law', 'lorentz force', 'solenoid', 'galvanometer']),
    ('cbse-12-physics', 'Magnetism and Matter', array['bar magnet', 'magnetic dipole', 'earth''s magnetism', 'diamagnetism', 'paramagnetism', 'ferromagnetism']),
    ('cbse-12-physics', 'Electromagnetic Induction', array['faraday''s law', 'lenz''s law', 'eddy currents', 'self induction', 'mutual induction', 'inductance']),
    ('cbse-12-physics', 'Alternating Current', array['ac circuits', 'lcr circuit', 'resonance', 'reactance', 'impedance', 'transformer', 'power factor']),
    ('cbse-12-physics', 'Electromagnetic Waves', array['displacement current', 'electromagnetic spectrum']),
    ('cbse-12-physics', 'Ray Optics and Optical Instruments', array['reflection', 'refraction', 'mirrors', 'lenses', 'total internal reflection', 'prism', 'microscope', 'telescope']),
    ('cbse-12-physics', 'Wave Optics', array['huygens principle', 'interference', 'young''s double slit', 'diffraction', 'polarisation']),
    ('cbse-12-physics', 'Dual Nature of Radiation and Matter', array['photoelectric effect', 'de broglie wavelength', 'photon', 'work function']),
    ('cbse-12-physics', 'Atoms', array['rutherford model', 'bohr model', 'hydrogen spectrum', 'alpha particle scattering']),
    ('cbse-12-physics', 'Nuclei', array['binding energy', 'mass defect', 'radioactivity', 'nuclear fission', 'nuclear fusion']),
    ('cbse-12-physics', 'Semiconductor Electronics', array['semiconductors', 'p-n junction', 'diode', 'rectifier', 'doping']),
    ('cbse-10-maths', 'Real Numbers', array['fundamental theorem of arithmetic', 'hcf', 'lcm', 'irrational numbers']),
    ('cbse-10-maths', 'Polynomials', array['zeroes of a polynomial', 'quadratic polynomial']),
    ('cbse-10-maths', 'Pair of Linear Equations in Two Variables', array['linear equations', 'substitution method', 'elimination method', 'simultaneous equations']),
    ('cbse-10-maths', 'Quadratic Equations', array['factorisation', 'quadratic formula', 'discriminant', 'nature of roots']),
    ('cbse-10-maths', 'Arithmetic Progressions', array['nth term', 'sum of n terms']),
    ('cbse-10-maths', 'Triangles', array['similar triangles', 'similarity', 'basic proportionality theorem']),
    ('cbse-10-maths', 'Coordinate Geometry', array['distance formula', 'section formula']),
    ('cbse-10-maths', 'Introduction to Trigonometry', array['trigonometric ratios', 'trigonometric identities']),
    ('cbse-10-maths', 'Some Applications of Trigonometry', array['heights and distances', 'angle of elevation', 'angle of depression']),
    ('cbse-10-maths', 'Circles', array['tangent to a circle']),
    ('cbse-10-maths', 'Areas Related to Circles', array['sector of a circle', 'segment of a circle', 'arc length']),
    ('cbse-10-maths', 'Surface Areas and Volumes', array['cylinder', 'cone', 'sphere', 'hemisphere', 'combination of solids']),
    ('cbse-10-maths', 'Statistics', array['mean of grouped data', 'median', 'mode of grouped data']),
    ('cbse-10-maths', 'Probability', array['classical probability', 'random experiment']),
    ('gate-cs', 'Engineering Mathematics', array['discrete mathematics', 'linear algebra', 'calculus', 'probability', 'graph theory', 'combinatorics']),
    ('gate-cs', 'Digital Logic', array['boolean algebra', 'combinational circuits', 'sequential circuits', 'number representation']),
    ('gate-cs', 'Computer Organization and Architecture', array['pipelining', 'cache', 'memory hierarchy', 'instruction set', 'addressing modes']),
    ('gate-cs', 'Programming and Data Structures', array['arrays', 'stacks', 'queues', 'linked lists', 'trees', 'binary search trees', 'heaps', 'graphs', 'recursion']),
    ('gate-cs', 'Algorithms', array['searching', 'sorting', 'hashing', 'asymptotic complexity', 'greedy', 'dynamic programming', 'divide and conquer', 'shortest paths', 'spanning trees']),
    ('gate-cs', 'Theory of Computation', array['regular expressions', 'finite automata', 'context-free grammars', 'pushdown automata', 'turing machines', 'undecidability']),
    ('gate-cs', 'Compiler Design', array['lexical analysis', 'parsing', 'syntax-directed translation', 'intermediate code', 'code optimisation']),
    ('gate-cs', 'Operating System', array['processes', 'threads', 'scheduling', 'synchronization', 'deadlock', 'memory management', 'virtual memory', 'file systems']),
    ('gate-cs', 'Databases', array['er model', 'relational algebra', 'sql', 'normalization', 'transactions', 'indexing', 'b+ trees']),
    ('gate-cs', 'Computer Networks', array['osi', 'tcp/ip', 'routing', 'ip addressing', 'tcp', 'udp', 'dns', 'http', 'flow control'])
  ) as k(code, title, words)
where u.syllabus_id = s.id and s.code = k.code and u.title = k.title and u.keywords = '{}';
