begin;
create or replace function public.enqueue_claude(founder text, request_id uuid, body text)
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
  -- Public API validates answers before adding 76 or 86 characters of labels.
  if length(body) > 1000 and (
    length(body) > 1086 or
    body !~ E'^Problem: .+\nSolution: .+\nTarget customer: .+\nMonthly price: .+\nCurrent alternative: .+' or
    (length(body) > 1076 and body !~ E'\nChannel: .+')
  ) then
    raise exception 'Invalid idea';
  end if;
  -- Reserve using the original size limit, then store the complete text
  -- in the same transaction before any worker can see the job.
  perform enqueue_mock(founder, request_id, left(body, 1000));
  if length(body) > 1000 then
    update ideas set idea_text = body where owner_id = founder
      and id = (select idea_id from runs where id = request_id);
  end if;
  update runs set persona_count = 20, engine_version = '0.3',
    models = '{claude-haiku-4-5,claude-sonnet-4-6}', consent_version = 'beta-1'
    where id = request_id;
  return request_id;
end $$;

commit;
