begin;
alter table public.runs add column lease_id uuid,
  add column lease_until timestamptz,
  add column attempts integer not null default 0;

-- The trusted caller supplies a stable request UUID and verified founder ID.
create function public.enqueue_mock(founder text, request_id uuid, body text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  quota integer;
  available integer;
  idea_key uuid;
begin
  if body is null or length(body) > 1000 or body !~ '[^[:space:]]' then
    raise exception 'Invalid idea';
  end if;
  select run_limit into strict quota from founders where owner_id = founder for update;
  if exists (select from runs r join ideas i on i.id = r.idea_id
             where r.id = request_id and r.owner_id = founder and i.idea_text = body) then
    return request_id;
  end if;
  select n into available from generate_series(1, quota) n
    where not exists (select from runs where owner_id = founder
                      and slot = n and status <> 'failed') limit 1;
  if available is null then raise exception 'Run limit reached'; end if;
  insert into ideas(owner_id, idea_text) values (founder, body) returning id into idea_key;
  insert into runs(id, owner_id, idea_id, run_limit, slot, persona_count, seed, engine_version, models)
    values (request_id, founder, idea_key, quota, available, 150, 1, '0.1', '{mock}');
  return request_id;
end $$;

create function public.claim_mock() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  job runs;
begin
  update runs set status = 'failed', lease_id = null, lease_until = null
    where status = 'running' and lease_until <= now() and attempts >= 3
      and models = '{mock}';
  select * into job from runs
    where models = '{mock}' and persona_count = 150 and seed = 1 and engine_version = '0.1'
      and (status = 'queued' or (status = 'running' and lease_until <= now()))
    order by created_at, id limit 1 for update skip locked;
  if not found then return null; end if;
  update runs set status = 'running', lease_id = gen_random_uuid(),
    lease_until = now() + interval '1 minute', attempts = attempts + 1
    where id = job.id returning * into job;
  return jsonb_build_object('id', job.id, 'lease', job.lease_id,
    'idea', (select idea_text from ideas where id = job.idea_id));
end $$;

create function public.finish_mock(job_id uuid, lease uuid, result jsonb)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  founder text;
begin
  update runs set status = case when result is null then 'failed' else 'completed' end,
    lease_id = null, lease_until = null
    where id = job_id and status = 'running' and lease_id = lease and lease_until > now()
    returning owner_id into founder;
  if not found then return false; end if;
  if result is not null then
    insert into reports(owner_id, run_id, report) values (founder, job_id, result);
  end if;
  return true;
end $$;

revoke all on function public.enqueue_mock(text,uuid,text), public.claim_mock(),
  public.finish_mock(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.enqueue_mock(text,uuid,text), public.claim_mock(),
  public.finish_mock(uuid,uuid,jsonb) to service_role;
commit;
