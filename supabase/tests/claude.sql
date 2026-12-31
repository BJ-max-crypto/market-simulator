set role service_role;
do $$
declare
  job uuid := gen_random_uuid();
  ticket jsonb;
begin
  assert not has_function_privilege('authenticated','claim_claude()', 'execute');
  insert into founders values ('beta',now(),now(),1);
  perform enqueue_claude('beta',job,'sample');
  perform enqueue_claude('beta',job,'sample');
  assert claim_mock() is null;
  ticket := claim_claude();
  assert ticket->>'id' = job::text;
  assert claim_claude() is null;
  assert not finish_claude(job,gen_random_uuid(),null,0,0);
  assert finish_claude(job,(ticket->>'lease')::uuid,null,100,0.001);
  assert exists(select from runs where id = job and status='failed' and tokens=100);
  job := enqueue_claude('beta',gen_random_uuid(),'retry');
  ticket := claim_claude();
  assert finish_claude(job,(ticket->>'lease')::uuid,'{"badge":"EXPERIMENTAL","limits":{}}',200,0.002);
  assert exists(select from reports where run_id=job);
end $$;
reset role;

set role service_role;
do $$
declare
  body text := 'Problem: ' || repeat('a',995) || E'\nSolution: b\nTarget customer: c\nMonthly price: d\nCurrent alternative: e\nChannel: f';
  job uuid := gen_random_uuid();
begin
  insert into founders values ('budget',now(),now(),1);
  assert length(body)=1086;
  perform enqueue_claude('budget',job,body);
  perform enqueue_claude('budget',job,body);
  assert claim_claude()->>'idea'=body;
  begin
    perform enqueue_claude('budget',gen_random_uuid(),body||'x');
    raise exception 'Expected rejection';
  exception when raise_exception then
    assert sqlerrm='Invalid idea';
  end;
end $$;
reset role;
