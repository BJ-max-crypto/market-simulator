reset role;
do $$
declare
  job uuid := gen_random_uuid();
  first_claim jsonb;
  retry jsonb;
begin
  if has_function_privilege('authenticated','claim_mock()', 'execute')
    or has_function_privilege('anon','enqueue_mock(text,uuid,text)', 'execute')
    or has_function_privilege('authenticated','finish_mock(uuid,uuid,jsonb)', 'execute')
    then raise exception 'Queue exposed'; end if;
  set local role service_role;
  insert into founders values ('fixture',now(),now(),1);
  perform enqueue_mock('fixture',job,'sample');
  perform enqueue_mock('fixture',job,'sample');
  begin
    perform enqueue_mock('fixture',gen_random_uuid(),'extra');
    raise exception 'Exceeded quota';
  exception when raise_exception then
    if sqlerrm <> 'Run limit reached' then raise; end if;
  end;
  first_claim := claim_mock();
  assert first_claim->>'idea' = 'sample';
  assert claim_mock() is null;
  reset role;
  update runs set lease_until = now() where id = job;
  set local role service_role;
  retry := claim_mock();
  assert not finish_mock(job,(first_claim->>'lease')::uuid,null);
  assert finish_mock(job,(retry->>'lease')::uuid,null);
  job := enqueue_mock('fixture',gen_random_uuid(),'retry');
  retry := claim_mock();
  assert finish_mock(job,(retry->>'lease')::uuid,'{"badge":"EXPERIMENTAL","limits":{}}');
  assert exists (select from reports where run_id = job);
  assert not finish_mock(job,(retry->>'lease')::uuid,null);
end $$;
