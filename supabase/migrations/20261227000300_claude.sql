begin;
alter table public.runs add column consent_version text;

create function public.enqueue_claude(founder text, request_id uuid, body text)
returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  -- Serialize budget reservations across all beta accounts.
  perform pg_advisory_xact_lock(2080142);
  if exists (select from runs where id = request_id) then
    if exists (select from runs r join ideas i on i.id = r.idea_id
               where r.id = request_id and r.owner_id = founder and i.idea_text = body
               and r.consent_version = 'beta-1') then return request_id; end if;
    raise exception 'Request conflict';
  end if;
  if (select count(*) from runs where consent_version is not null
      and created_at >= now() - interval '24 hours') >= 60 then
    raise exception 'Run limit reached';
  end if;
  -- Reuse the existing transactional founder slot reservation. The intermediate
  -- row is invisible to other workers until this transaction commits.
  perform enqueue_mock(founder, request_id, body);
  update runs set persona_count = 20, engine_version = '0.2',
    models = '{claude-haiku-4-5,claude-sonnet-4-6}', consent_version = 'beta-1'
    where id = request_id;
  return request_id;
end $$;

create function public.claim_claude() returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  job runs;
begin
  update runs set status = 'failed', lease_id = null, lease_until = null
    where consent_version = 'beta-1' and status = 'running' and lease_until <= now();
  select * into job from runs where status = 'queued' and consent_version = 'beta-1'
    order by created_at, id limit 1 for update skip locked;
  if not found then return null; end if;
  update runs set status = 'running', lease_id = gen_random_uuid(),
    lease_until = now() + interval '5 minutes', attempts = attempts + 1
    where id = job.id returning * into job;
  return jsonb_build_object('id',job.id,'lease',job.lease_id,
    'idea',(select idea_text from ideas where id = job.idea_id));
end $$;

create function public.finish_claude(job_id uuid, lease uuid, result jsonb,
  token_count bigint, cost_usd numeric) returns boolean
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  update runs set tokens = token_count, estimated_cost_usd = cost_usd
    where id = job_id and consent_version = 'beta-1' and status = 'running'
      and lease_id = lease and lease_until > now();
  if not found then return false; end if;
  return finish_mock(job_id, lease, result);
end $$;

revoke all on function public.enqueue_claude(text,uuid,text), public.claim_claude(),
  public.finish_claude(uuid,uuid,jsonb,bigint,numeric) from public, anon, authenticated;
grant execute on function public.enqueue_claude(text,uuid,text), public.claim_claude(),
  public.finish_claude(uuid,uuid,jsonb,bigint,numeric) to service_role;
commit;
