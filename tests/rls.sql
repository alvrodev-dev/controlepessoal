-- Executar em um projeto de TESTE após schema.sql, com duas contas de teste.
-- O teste usa JWTs simulados via SET LOCAL e desfaz as gravações ao final.
begin;

do $$
declare
  users uuid[];
  tab text;
begin
  select array_agg(id) into users from (select id from auth.users order by id limit 2) x;
  if coalesce(array_length(users, 1), 0) < 2 then
    raise exception 'Crie duas contas de teste antes de executar.';
  end if;
  perform set_config('test.owner', users[1]::text, true);
  perform set_config('test.other', users[2]::text, true);
  perform set_config('test.area', gen_random_uuid()::text, true);
  foreach tab in array array['areas','weekly_history','goals','pomodoro_sessions','study_records','user_settings'] loop
    if has_table_privilege('anon', 'public.' || tab, 'select,insert,update,delete') then
      raise exception 'Permissão anônima na tabela %', tab;
    end if;
  end loop;
  if has_function_privilege('anon', 'public.p2031_read(uuid)', 'execute') or
     has_function_privilege('anon', 'public.p2031_write(uuid,bigint,jsonb,text)', 'execute') then
    raise exception 'RPC liberada para anônimos';
  end if;
end;
$$;

set local role authenticated;

do $$
declare
  owner_id uuid := current_setting('test.owner')::uuid;
  other_id uuid := current_setting('test.other')::uuid;
  test_area uuid := current_setting('test.area')::uuid;
  tab text;
  seen boolean;
begin
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub',owner_id,'is_anonymous',false)::text, true);

  insert into public.user_settings(user_id) values (owner_id) on conflict do nothing;
  insert into public.areas(id, name, icon, color, position)
    values (test_area, test_area::text, 'book', '#35baff', 2147483647);
  insert into public.weekly_history(area_id, week_start) values (test_area,'2026-12-21');
  insert into public.goals(area_id, week_start, title, priority, minutes, start_date, due_date)
    values (test_area,'2026-12-21','Teste','low',5,'2026-12-21','2026-12-21');
  insert into public.pomodoro_sessions(area_id, week_start, kind, duration_ms, recorded_ms)
    values (test_area,'2026-12-21','focus',60000,0);
  insert into public.study_records(area_id, week_start, duration_ms, recorded_ms)
    values (test_area,'2026-12-21',60000,0);
  if public.p2031_read(owner_id) is null then raise exception 'Proprietário sem acesso'; end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub',owner_id,'is_anonymous',true)::text, true);
  if public.p2031_read(owner_id) is not null then raise exception 'Acesso anônimo indevido'; end if;

  perform set_config('request.jwt.claim.sub', other_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub',other_id,'is_anonymous',false)::text, true);
  foreach tab in array array['areas','weekly_history','goals','pomodoro_sessions','study_records','user_settings'] loop
    execute format('select exists (select 1 from public.%I where user_id = $1)', tab) into seen using owner_id;
    if seen then raise exception 'Vazamento em %', tab; end if;
  end loop;
  if public.p2031_read(owner_id) is not null then raise exception 'Vazamento via RPC'; end if;
  update public.areas set name = 'Incorreto' where id = test_area;
  if found then raise exception 'Atualização indevida'; end if;
  delete from public.areas where id = test_area;
  if found then raise exception 'Exclusão indevida'; end if;
  begin
    insert into public.weekly_history(user_id, area_id, week_start) values (owner_id, test_area, '2026-12-28');
    raise exception 'Escrita em nome de outra conta';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.weekly_history(area_id, week_start) values (test_area, '2026-12-28');
    raise exception 'Referência cruzada indevida';
  exception when foreign_key_violation then null;
  end;
  begin
    perform public.p2031_write(owner_id, 0, '{}'::jsonb, 'restore');
    raise exception 'Escrita indevida via RPC';
  exception when insufficient_privilege then null;
  end;
end;
$$;

rollback;
