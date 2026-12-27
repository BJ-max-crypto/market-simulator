set role service_role;
do $$
declare
  u text;
  idea uuid;
  persona uuid;
  job uuid;
  first_persona uuid;
begin
  foreach u in array array['user_A','user_B'] loop
    insert into founders values (u, now(), now(), 1);
    insert into ideas(owner_id, idea_text) values (u, 'sample') returning id into idea;
    insert into personas(owner_id, attributes) values (u, '{}') returning id into persona;
    insert into runs(owner_id, idea_id, run_limit, slot, persona_count, seed, engine_version, models)
      values (u, idea, 1, 1, 500, 1, '0.1', '{mock}') returning id into job;
    begin
      insert into runs select gen_random_uuid(), u, idea, 1, 1, 'queued', 1, 1, '0.1', '{mock}', 0, 0, now();
      raise exception 'double booking allowed';
    exception when unique_violation then null;
    end;
    begin
      insert into runs values (default, u, idea, 1, 2, 'queued', 1, 1, '0.1', '{mock}');
      raise exception 'over quota';
    exception when check_violation then null;
    end;
    update runs set status = 'failed' where id = job;
    begin
      insert into runs values (default, u, idea, 1, 1, 'queued', 501, 1, '0.1', '{mock}');
      raise exception 'persona cap exceeded';
    exception when check_violation then null;
    end;
    insert into runs values (default, u, idea, 1, 1, 'completed', 1, 1, '0.1', '{mock}')
      returning id into job;
    if first_persona is not null then
      begin
        insert into responses values (u, job, first_persona, 'mock', 'sample', 3);
        raise exception 'cross-owner response';
      exception when foreign_key_violation then null;
      end;
    end if;
    first_persona := persona;
    insert into responses values (u, job, persona, 'mock', 'sample', 3);
    insert into reports values (u, job, '{"badge":"EXPERIMENTAL","limits":{}}');
  end loop;
end $$;
reset role;

set role authenticated;
do $$
declare
  u text;
  t text;
  visible integer;
  leaked integer;
begin
  foreach t in array array['founders','ideas','runs','personas','responses','reports'] loop
    if has_table_privilege('anon', t, 'select,insert,update,delete')
       or has_table_privilege('authenticated', t, 'insert,update,delete,truncate') then
      raise exception 'unsafe grants on %', t;
    end if;
    foreach u in array array['user_A','user_B',null] loop
      perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
      execute format('select count(*), count(*) filter (where owner_id is distinct from $1) from %I', t)
        into visible, leaked using u;
      if leaked > 0 or visible <> (case when u is null then 0 when t='runs' then 2 else 1 end) then
        raise exception 'incorrect visibility for % on %', u, t;
      end if;
    end loop;
  end loop;
end $$;
