-- Projeto 2031 · Supabase / PostgreSQL 15+
-- Execute no SQL Editor de um projeto dedicado. Todas as alterações são atômicas.
begin;

create table if not exists public.areas (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  icon text not null check (icon in ('target','shield','sun','book','case','heart','flag','star')),
  color text not null check (color in ('#35baff','#49cf9a','#b397ff','#efb951','#ff8e69','#f58fb9','#52d7df','#b4c2d7')),
  position integer not null check (position >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  unique (user_id, position) deferrable initially deferred,
  check ((id = '00000000-0000-4000-8000-000000000001') = (position = 0))
);
create unique index if not exists areas_name_idx on public.areas (user_id, lower(btrim(name)));

-- As metas e os registros permanecem vinculados à sua semana de origem.
-- Percentuais e totais são derivados desses registros, sem contadores redundantes.
create table if not exists public.weekly_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  area_id uuid not null,
  week_start date not null check (extract(isodow from week_start) = 1),
  target_minutes integer check (target_minutes between 1 and 10080),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, area_id) references public.areas(user_id, id) on delete cascade,
  unique (user_id, area_id, week_start)
);

create table if not exists public.goals (
  user_id uuid not null default auth.uid(),
  id uuid not null default gen_random_uuid(),
  area_id uuid not null,
  week_start date not null,
  title text not null check (char_length(btrim(title)) between 1 and 180),
  priority text not null check (priority in ('high','medium','low')),
  minutes integer not null check (minutes between 0 and 10080),
  start_date date not null,
  due_date date not null check (due_date >= start_date),
  done boolean not null default false,
  forwarded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  unique (user_id, id, area_id, week_start),
  foreign key (user_id, area_id, week_start)
    references public.weekly_history(user_id, area_id, week_start) on delete cascade
);
alter table public.goals add column if not exists start_time time(0);
alter table public.goals add column if not exists recurrence jsonb
  check (recurrence is null or (jsonb_typeof(recurrence) = 'object'
    and recurrence ?& array['id','days','from'] and (recurrence->>'days')::int between 1 and 127));
create unique index if not exists goals_series_day_idx
  on public.goals(user_id, (recurrence->>'id'), start_date) where recurrence is not null;
create index if not exists goals_week_idx on public.goals(user_id, area_id, week_start, due_date);

-- As chaves diferíveis permitem mover a meta e seus registros na mesma transação.
create table if not exists public.pomodoro_sessions (
  user_id uuid not null default auth.uid(),
  id uuid not null default gen_random_uuid(),
  area_id uuid not null,
  week_start date not null,
  goal_id uuid,
  kind text not null check (kind in ('focus','short','long','partial')),
  duration_ms integer not null check (duration_ms between 1 and 604800000),
  recorded_ms bigint not null check (recorded_ms between 0 and 8640000000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, area_id, week_start)
    references public.weekly_history(user_id, area_id, week_start) on delete cascade,
  foreign key (user_id, goal_id, area_id, week_start)
    references public.goals(user_id, id, area_id, week_start) deferrable initially deferred
);
create index if not exists pomodoro_week_idx on public.pomodoro_sessions(user_id, area_id, week_start, recorded_ms);
create index if not exists pomodoro_goal_idx on public.pomodoro_sessions(user_id, goal_id);

create table if not exists public.study_records (
  user_id uuid not null default auth.uid(),
  id uuid not null default gen_random_uuid(),
  area_id uuid not null,
  week_start date not null,
  goal_id uuid,
  duration_ms integer not null check (duration_ms between 1 and 604800000),
  recorded_ms bigint not null check (recorded_ms between 0 and 8640000000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, area_id, week_start)
    references public.weekly_history(user_id, area_id, week_start) on delete cascade,
  foreign key (user_id, goal_id, area_id, week_start)
    references public.goals(user_id, id, area_id, week_start) deferrable initially deferred
);
create index if not exists study_week_idx on public.study_records(user_id, area_id, week_start, recorded_ms);
create index if not exists study_goal_idx on public.study_records(user_id, goal_id);

create table if not exists public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  revision bigint not null default 0 check (revision >= 0),
  migrated_at timestamptz,
  focus integer not null default 25 check (focus between 1 and 180),
  short integer not null default 5 check (short between 1 and 180),
  long integer not null default 15 check (long between 1 and 180),
  sound boolean not null default true,
  mode text not null default 'focus' check (mode in ('focus','short','long')),
  cycle integer not null default 0 check (cycle between 0 and 3),
  duration_ms integer not null default 1500000 check (duration_ms between 60000 and 10800000),
  elapsed_ms integer not null default 0 check (elapsed_ms >= 0 and elapsed_ms < duration_ms),
  started_ms bigint check (started_ms between 0 and 8640000000000000),
  area_id uuid,
  goal_id uuid,
  week_start date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((area_id is not null and week_start is not null) or
         (area_id is null and week_start is null and goal_id is null and started_ms is null and elapsed_ms = 0)),
  foreign key (user_id, area_id, week_start)
    references public.weekly_history(user_id, area_id, week_start) deferrable initially deferred,
  foreign key (user_id, goal_id, area_id, week_start)
    references public.goals(user_id, id, area_id, week_start) deferrable initially deferred
);

create or replace function public.p2031_stamp()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.p2031_stamp() from public, anon, authenticated;

-- Todos os objetos expostos seguem a mesma política de proprietário, inclusive nas escritas.
do $$
declare
  tab text;
begin
  foreach tab in array array['areas','weekly_history','goals','pomodoro_sessions','study_records','user_settings'] loop
    execute format('alter table public.%I enable row level security', tab);
    execute format('revoke all on public.%I from public, anon, authenticated', tab);
    execute format('grant select, insert, update, delete on public.%I to authenticated', tab);
    execute format('drop policy if exists own_rows on public.%I', tab);
    execute format($policy$
      create policy own_rows on public.%I for all to authenticated
      using (user_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') = 'false')
      with check (user_id = (select auth.uid()) and coalesce((select auth.jwt())->>'is_anonymous','false') = 'false')
    $policy$, tab);
    execute format('drop trigger if exists stamp on public.%I', tab);
    execute format('create trigger stamp before update on public.%I for each row execute function public.p2031_stamp()', tab);
  end loop;
end;
$$;

-- Uma leitura consistente, inclusive quando o histórico tem mais de 1.000 linhas.
create or replace function public.p2031_read(account_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'supportsStartTime', true, 'supportsRecurrence', true, 'revision', u.revision, 'migrated', u.migrated_at is not null,
    'document', jsonb_build_object(
      'version', 3,
      'settings', jsonb_build_object('focus', u.focus, 'short', u.short, 'long', u.long, 'sound', u.sound),
      'timer', jsonb_build_object(
        'mode', u.mode, 'cycle', u.cycle, 'duration', u.duration_ms, 'elapsed', u.elapsed_ms,
        'started', u.started_ms, 'areaId', u.area_id, 'goalId', u.goal_id, 'week', u.week_start),
      'areas', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', a.id, 'name', a.name, 'icon', a.icon, 'color', a.color,
          'targets', coalesce((select jsonb_object_agg(w.week_start::text, w.target_minutes)
            from public.weekly_history w where w.user_id = u.user_id and w.area_id = a.id
              and w.target_minutes is not null), '{}'::jsonb)
        ) order by a.position) from public.areas a where a.user_id = u.user_id
      ), '[]'::jsonb),
      'goals', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', g.id, 'areaId', g.area_id, 'week', g.week_start, 'title', g.title, 'priority', g.priority,
          'minutes', g.minutes, 'start', g.start_date, 'startTime', to_char(g.start_time, 'HH24:MI'), 'due', g.due_date, 'done', g.done, 'forwarded', g.forwarded, 'recurrence', g.recurrence
        ) order by g.created_at, g.id) from public.goals g where g.user_id = u.user_id
      ), '[]'::jsonb),
      'sessions', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', s.id, 'areaId', s.area_id, 'week', s.week_start, 'goalId', s.goal_id,
          'kind', s.kind, 'ms', s.duration_ms, 'at', s.recorded_ms
        ) order by s.recorded_ms, s.id) from (
          select id, area_id, week_start, goal_id, kind, duration_ms, recorded_ms
          from public.pomodoro_sessions where user_id = u.user_id
          union all
          select id, area_id, week_start, goal_id, 'manual', duration_ms, recorded_ms
          from public.study_records where user_id = u.user_id
        ) s
      ), '[]'::jsonb)
    )
  ) from public.user_settings u where u.user_id = account_id and u.user_id = auth.uid();
$$;

-- O cliente envia só as linhas alteradas. A revisão serializa edições entre dispositivos.
create or replace function public.p2031_write(
  account_id uuid, base_revision bigint, changes jsonb, operation text
) returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  current_revision bigint;
  migrated timestamptz;
  prefs jsonb := changes->'settings';
  timer jsonb := changes->'timer';
begin
  if owner_id is null or owner_id is distinct from account_id or
     coalesce(auth.jwt()->>'is_anonymous','false') <> 'false' then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if operation is null or operation not in ('save','restore','migrate') then
    raise exception 'Operação inválida';
  end if;
  if base_revision = 0 then
    insert into public.user_settings(user_id) values (owner_id) on conflict (user_id) do nothing;
  end if;
  select revision, migrated_at into current_revision, migrated
    from public.user_settings where user_id = owner_id for update;
  if not found or current_revision is distinct from base_revision then
    raise exception 'Revisão desatualizada' using errcode = '40001';
  end if;
  if operation = 'migrate' and migrated is not null then
    raise exception 'Migração já realizada' using errcode = 'P2031';
  end if;

  if operation in ('migrate','restore') then
    delete from public.areas where user_id = owner_id;
  else
    delete from public.study_records where user_id = owner_id and id in
      (select value::uuid from jsonb_array_elements_text(changes->'deletedSessions'));
    delete from public.pomodoro_sessions where user_id = owner_id and id in
      (select value::uuid from jsonb_array_elements_text(changes->'deletedSessions'));
    delete from public.goals where user_id = owner_id and id in
      (select value::uuid from jsonb_array_elements_text(changes->'deletedGoals'));
    delete from public.areas where user_id = owner_id and id in
      (select value::uuid from jsonb_array_elements_text(changes->'deletedAreas'));
  end if;

  insert into public.areas(user_id,id,name,icon,color,position)
    select owner_id, a.id, a.name, a.icon, a.color, a.position
    from jsonb_to_recordset(changes->'areas') a(id uuid, name text, icon text, color text, position integer)
  on conflict (user_id,id) do update set
    name = excluded.name, icon = excluded.icon, color = excluded.color, position = excluded.position;
  if not exists (select 1 from public.areas where user_id = owner_id and position = 0) then
    raise exception 'Área padrão ausente';
  end if;

  insert into public.weekly_history(user_id,area_id,week_start,target_minutes)
    select owner_id, (a->>'id')::uuid, t.key::date, t.value::integer
    from jsonb_array_elements(changes->'areas') a
    cross join lateral jsonb_each_text(a->'targets') t
  on conflict (user_id,area_id,week_start) do update set target_minutes = excluded.target_minutes;

  insert into public.weekly_history(user_id,area_id,week_start)
    select distinct owner_id, (item->>'areaId')::uuid, (item->>'week')::date
    from jsonb_array_elements((changes->'goals') || (changes->'sessions') || jsonb_build_array(timer)) item
    where item->>'areaId' is not null
  on conflict (user_id,area_id,week_start) do nothing;

  insert into public.goals(user_id,id,area_id,week_start,title,priority,minutes,start_date,due_date,done,forwarded,recurrence,start_time)
    select owner_id, g.id, g."areaId", g.week, g.title, g.priority, g.minutes, g."start", g.due, g.done, g.forwarded, g.recurrence, g."startTime"
    from jsonb_to_recordset(changes->'goals') g(id uuid, "areaId" uuid, week date, title text,
      priority text, minutes integer, "start" date, due date, done boolean, forwarded boolean, recurrence jsonb, "startTime" time)
  on conflict (user_id,id) do update set
    area_id = excluded.area_id, week_start = excluded.week_start, title = excluded.title,
    priority = excluded.priority, minutes = excluded.minutes, start_date = excluded.start_date,
    due_date = excluded.due_date, done = excluded.done, forwarded = excluded.forwarded, recurrence = excluded.recurrence, start_time = excluded.start_time;

  insert into public.study_records(user_id,id,area_id,week_start,goal_id,duration_ms,recorded_ms)
    select owner_id, s.id, s."areaId", s.week, s."goalId", s.ms, s."at"
    from jsonb_to_recordset(changes->'sessions') s(id uuid, "areaId" uuid, week date,
      "goalId" uuid, ms integer, "at" bigint, kind text) where s.kind = 'manual'
  on conflict (user_id,id) do update set
    area_id = excluded.area_id, week_start = excluded.week_start, goal_id = excluded.goal_id,
    duration_ms = excluded.duration_ms, recorded_ms = excluded.recorded_ms;

  insert into public.pomodoro_sessions(user_id,id,area_id,week_start,goal_id,kind,duration_ms,recorded_ms)
    select owner_id, s.id, s."areaId", s.week, s."goalId", s.kind, s.ms, s."at"
    from jsonb_to_recordset(changes->'sessions') s(id uuid, "areaId" uuid, week date,
      "goalId" uuid, ms integer, "at" bigint, kind text) where s.kind <> 'manual'
  on conflict (user_id,id) do update set
    area_id = excluded.area_id, week_start = excluded.week_start, goal_id = excluded.goal_id,
    duration_ms = excluded.duration_ms, recorded_ms = excluded.recorded_ms, kind = excluded.kind;

  update public.user_settings set
    revision = current_revision + 1,
    migrated_at = case when operation = 'migrate' then now() else migrated end,
    focus = (prefs->>'focus')::integer, short = (prefs->>'short')::integer,
    long = (prefs->>'long')::integer, sound = (prefs->>'sound')::boolean,
    mode = timer->>'mode', cycle = (timer->>'cycle')::integer,
    duration_ms = (timer->>'duration')::integer, elapsed_ms = (timer->>'elapsed')::integer,
    started_ms = (timer->>'started')::bigint, area_id = (timer->>'areaId')::uuid,
    goal_id = (timer->>'goalId')::uuid, week_start = (timer->>'week')::date
  where user_id = owner_id;
  return current_revision + 1;
end;
$$;

revoke all on function public.p2031_read(uuid) from public, anon;
revoke all on function public.p2031_write(uuid,bigint,jsonb,text) from public, anon;
grant execute on function public.p2031_read(uuid) to authenticated;
grant execute on function public.p2031_write(uuid,bigint,jsonb,text) to authenticated;

-- Cada transação altera a revisão uma vez. Nenhum DELETE precisa ser transmitido.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_settings') then
    alter publication supabase_realtime add table public.user_settings;
  end if;
end;
$$;
notify pgrst, 'reload schema';
commit;
