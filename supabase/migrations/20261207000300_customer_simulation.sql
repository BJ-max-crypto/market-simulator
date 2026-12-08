-- Customer simulation: every selected customer's synthetic reaction to the
-- confirmed business idea. Work is tracked per customer in a lease-based
-- queue so runs can be processed in batches, retried, and resumed.

alter table public.simulations drop constraint simulations_status_check;
alter table public.simulations add constraint simulations_status_check check (
  status in (
    'draft', 'analysis_ready', 'analysis_confirmed', 'population_selected',
    'simulating', 'simulation_completed'
  )
);

-- One run per simulation. The idea snapshot is frozen when the run starts so
-- every customer evaluates exactly the same idea, even if the analysis is
-- edited later.
create table public.simulation_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  simulation_id uuid not null unique references public.simulations (id) on delete cascade,
  selection_id uuid not null references public.population_selections (id) on delete restrict,
  selection_revision integer not null,
  analysis_id uuid not null references public.business_idea_analyses (id) on delete restrict,
  idea_snapshot jsonb not null,
  status text not null default 'running' check (status in ('running', 'paused', 'completed')),
  batch_size integer not null check (batch_size between 1 and 50),
  max_attempts integer not null default 3 check (max_attempts between 1 and 10),
  model text not null,
  prompt_version text not null,
  total_customers integer not null check (total_customers >= 0),
  usage jsonb not null default '{"input_tokens": 0, "output_tokens": 0, "calls": 0}'::jsonb,
  last_error text,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, simulation_id)
);

create index simulation_runs_user_idx on public.simulation_runs (user_id);

-- The work queue: one row per selected customer.
create table public.simulation_run_items (
  run_id uuid not null,
  simulation_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  customer_id uuid not null,
  population_id uuid not null,
  segment_key text not null,
  intent text not null,
  position integer not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'completed', 'failed')),
  attempts integer not null default 0,
  last_error text,
  lease_token uuid,
  lease_expires_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (run_id, customer_id),
  unique (simulation_id, customer_id),
  foreign key (run_id, simulation_id) references public.simulation_runs (id, simulation_id) on delete cascade,
  -- Only customers in the simulation's population can be simulated, and the
  -- population can't be replaced underneath a run.
  foreign key (simulation_id, customer_id)
    references public.population_selection_members (simulation_id, customer_id) on delete restrict,
  foreign key (customer_id, population_id)
    references public.customer_profiles (id, population_id) on delete restrict
);

create index simulation_run_items_queue_idx on public.simulation_run_items (run_id, status, position);

-- Synthetic responses. Written only through record_simulation_response and
-- never updated: there is no update policy.
create table public.simulation_responses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  run_id uuid not null references public.simulation_runs (id) on delete cascade,
  simulation_id uuid not null references public.simulations (id) on delete cascade,
  customer_id uuid not null,
  population_id uuid not null,
  segment_key text not null,
  intent text not null,
  product_interest smallint not null check (product_interest between 0 and 100),
  purchase_likelihood smallint not null check (purchase_likelihood between 0 and 100),
  perceived_value jsonb not null,
  price_reaction jsonb not null,
  primary_motivation text not null,
  main_objections text[] not null default '{}',
  perceived_problems text[] not null default '{}',
  feature_preferences jsonb not null default '[]'::jsonb,
  overall_reaction jsonb not null,
  reasoning text not null,
  research_answers jsonb not null default '[]'::jsonb,
  -- Every row is a model-generated simulation, never real customer research.
  is_synthetic boolean not null default true check (is_synthetic),
  model text not null,
  prompt_version text not null,
  usage jsonb,
  attempts integer not null,
  created_at timestamptz not null default now(),
  -- At most one response per customer per simulation.
  unique (simulation_id, customer_id),
  foreign key (simulation_id, customer_id)
    references public.simulation_run_items (simulation_id, customer_id) on delete cascade,
  foreign key (customer_id, population_id)
    references public.customer_profiles (id, population_id) on delete restrict
);

create index simulation_responses_run_idx on public.simulation_responses (run_id);
create index simulation_responses_customer_idx on public.simulation_responses (customer_id);

create trigger simulation_runs_set_updated_at before update on public.simulation_runs
  for each row execute function public.set_updated_at();
create trigger simulation_run_items_set_updated_at before update on public.simulation_run_items
  for each row execute function public.set_updated_at();

alter table public.simulation_runs enable row level security;
alter table public.simulation_run_items enable row level security;
alter table public.simulation_responses enable row level security;

create policy "Users read their own simulation runs"
  on public.simulation_runs for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Users create runs for their own simulations"
  on public.simulation_runs for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.simulations s where s.id = simulation_id and s.user_id = (select auth.uid()))
  );
create policy "Users update their own simulation runs"
  on public.simulation_runs for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users read their own run items"
  on public.simulation_run_items for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Users create items for their own runs"
  on public.simulation_run_items for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.simulation_runs r where r.id = run_id and r.user_id = (select auth.uid()))
  );
create policy "Users update their own run items"
  on public.simulation_run_items for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users read their own simulation responses"
  on public.simulation_responses for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Users record responses for their own runs"
  on public.simulation_responses for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.simulation_runs r where r.id = run_id and r.user_id = (select auth.uid()))
  );

-- Marks a run completed once no customer is pending or in progress.
create or replace function public.refresh_simulation_run(p_run_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_run public.simulation_runs;
begin
  -- NO KEY UPDATE, not UPDATE: foreign-key checks from concurrent response
  -- inserts hold KEY SHARE on this row, and FOR UPDATE would deadlock with them.
  select * into v_run from public.simulation_runs where id = p_run_id for no key update;
  if not found then
    raise exception 'Simulation run not found' using errcode = 'P0002';
  end if;
  if v_run.status = 'running' and not exists (
    select 1 from public.simulation_run_items
    where run_id = p_run_id and status in ('pending', 'processing')
  ) then
    update public.simulation_runs set status = 'completed', completed_at = now() where id = p_run_id;
    update public.simulations set status = 'simulation_completed' where id = v_run.simulation_id;
    return 'completed';
  end if;
  return v_run.status;
end;
$$;

-- Starts the run for a simulation, or returns the existing one. Requires a
-- confirmed analysis and a confirmed population.
create or replace function public.start_simulation_run(
  p_simulation_id uuid,
  p_batch_size integer,
  p_max_attempts integer,
  p_model text,
  p_prompt_version text,
  p_idea_snapshot jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_run_id uuid;
  v_selection public.population_selections;
  v_analysis_id uuid;
  v_count integer;
begin
  select id into v_run_id from public.simulation_runs where simulation_id = p_simulation_id;
  if found then
    return v_run_id;
  end if;

  select * into v_selection from public.population_selections where simulation_id = p_simulation_id for update;
  if not found or v_selection.status <> 'confirmed' then
    raise exception 'Confirm the population before starting the simulation' using errcode = 'P0001';
  end if;
  select id into v_analysis_id from public.business_idea_analyses
    where simulation_id = p_simulation_id and status = 'confirmed';
  if not found then
    raise exception 'Confirm the business idea analysis before starting the simulation' using errcode = 'P0001';
  end if;

  insert into public.simulation_runs (
    simulation_id, selection_id, selection_revision, analysis_id, idea_snapshot,
    batch_size, max_attempts, model, prompt_version, total_customers
  ) values (
    p_simulation_id, v_selection.id, v_selection.revision, v_analysis_id, p_idea_snapshot,
    p_batch_size, p_max_attempts, p_model, p_prompt_version, v_selection.selected_count
  )
  on conflict (simulation_id) do nothing
  returning id into v_run_id;

  if v_run_id is null then
    select id into v_run_id from public.simulation_runs where simulation_id = p_simulation_id;
    return v_run_id;
  end if;

  insert into public.simulation_run_items (
    run_id, simulation_id, customer_id, population_id, segment_key, intent, position
  )
  select v_run_id, m.simulation_id, m.customer_id, m.population_id, m.segment_key, m.intent, m.position
  from public.population_selection_members m
  where m.selection_id = v_selection.id;
  get diagnostics v_count = row_count;

  update public.simulation_runs set total_customers = v_count where id = v_run_id;
  update public.simulations set status = 'simulating' where id = p_simulation_id;
  return v_run_id;
end;
$$;

-- Claims up to p_limit customers for processing under one lease token.
-- SKIP LOCKED lets several workers claim concurrently without overlap.
-- Expired leases (an interrupted worker) are reclaimed; customers that have
-- used every attempt are marked failed.
create or replace function public.claim_simulation_items(
  p_run_id uuid,
  p_limit integer,
  p_lease_seconds integer
)
returns setof public.simulation_run_items
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_run public.simulation_runs;
  v_token uuid := gen_random_uuid();
begin
  select * into v_run from public.simulation_runs where id = p_run_id;
  if not found then
    raise exception 'Simulation run not found' using errcode = 'P0002';
  end if;
  if v_run.status <> 'running' then
    return;
  end if;

  update public.simulation_run_items
    set status = 'failed', lease_token = null, lease_expires_at = null,
        last_error = coalesce(last_error, 'Processing was interrupted too many times.')
    where run_id = p_run_id and status = 'processing'
      and lease_expires_at < now() and attempts >= v_run.max_attempts;

  return query
  update public.simulation_run_items i
    set status = 'processing',
        attempts = i.attempts + 1,
        lease_token = v_token,
        lease_expires_at = now() + make_interval(secs => p_lease_seconds)
  where (i.run_id, i.customer_id) in (
    select c.run_id, c.customer_id
    from public.simulation_run_items c
    where c.run_id = p_run_id
      and c.attempts < v_run.max_attempts
      and (c.status = 'pending' or (c.status = 'processing' and c.lease_expires_at < now()))
    order by c.position
    limit p_limit
    for update skip locked
  )
  returning i.*;
end;
$$;

-- Stores one validated response and completes the customer's work item.
-- Idempotent: a stale lease or an existing response writes nothing.
create or replace function public.record_simulation_response(
  p_run_id uuid,
  p_customer_id uuid,
  p_lease_token uuid,
  p_response jsonb,
  p_model text,
  p_usage jsonb
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_item public.simulation_run_items;
  v_prompt_version text;
begin
  -- Lock the run first so concurrent saves for one run queue instead of
  -- interleaving item, response and run locks in different orders.
  select prompt_version into v_prompt_version from public.simulation_runs where id = p_run_id for no key update;
  select * into v_item from public.simulation_run_items
    where run_id = p_run_id and customer_id = p_customer_id
      and status = 'processing' and lease_token = p_lease_token
    for update;
  if not found then
    return false;
  end if;

  insert into public.simulation_responses (
    run_id, simulation_id, customer_id, population_id, segment_key, intent,
    product_interest, purchase_likelihood, perceived_value, price_reaction,
    primary_motivation, main_objections, perceived_problems, feature_preferences,
    overall_reaction, reasoning, research_answers, model, prompt_version, usage, attempts
  ) values (
    v_item.run_id, v_item.simulation_id, v_item.customer_id, v_item.population_id, v_item.segment_key, v_item.intent,
    (p_response->>'product_interest')::smallint,
    (p_response->>'purchase_likelihood')::smallint,
    p_response->'perceived_value',
    p_response->'price_reaction',
    p_response->>'primary_motivation',
    array(select jsonb_array_elements_text(coalesce(p_response->'main_objections', '[]'::jsonb))),
    array(select jsonb_array_elements_text(coalesce(p_response->'perceived_problems', '[]'::jsonb))),
    coalesce(p_response->'feature_preferences', '[]'::jsonb),
    p_response->'overall_reaction',
    p_response->>'reasoning',
    coalesce(p_response->'research_answers', '[]'::jsonb),
    p_model, v_prompt_version, p_usage, v_item.attempts
  )
  on conflict (simulation_id, customer_id) do nothing;

  update public.simulation_run_items
    set status = 'completed', lease_token = null, lease_expires_at = null, last_error = null
    where run_id = p_run_id and customer_id = p_customer_id;

  update public.simulation_runs set usage = jsonb_build_object(
      'input_tokens', coalesce((usage->>'input_tokens')::bigint, 0) + coalesce((p_usage->>'input_tokens')::bigint, 0),
      'output_tokens', coalesce((usage->>'output_tokens')::bigint, 0) + coalesce((p_usage->>'output_tokens')::bigint, 0),
      'calls', coalesce((usage->>'calls')::bigint, 0) + coalesce((p_usage->>'calls')::bigint, 1)
    )
    where id = p_run_id;

  perform public.refresh_simulation_run(p_run_id);
  return true;
end;
$$;

-- Records a failed attempt. The customer goes back to the queue until every
-- attempt is used, then is marked failed.
create or replace function public.fail_simulation_item(
  p_run_id uuid,
  p_customer_id uuid,
  p_lease_token uuid,
  p_error text
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status text;
begin
  perform 1 from public.simulation_runs where id = p_run_id for no key update;
  update public.simulation_run_items i
    set status = case when i.attempts >= r.max_attempts then 'failed' else 'pending' end,
        last_error = left(p_error, 500), lease_token = null, lease_expires_at = null
    from public.simulation_runs r
    where r.id = i.run_id and i.run_id = p_run_id and i.customer_id = p_customer_id
      and i.status = 'processing' and i.lease_token = p_lease_token
    returning i.status into v_status;
  perform public.refresh_simulation_run(p_run_id);
  return v_status;
end;
$$;

-- Returns claimed customers to the queue without using up an attempt, for
-- failures that aren't the customer's fault (rate limits, configuration).
create or replace function public.release_simulation_items(
  p_run_id uuid,
  p_lease_token uuid,
  p_customer_ids uuid[]
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.simulation_run_items
    set status = 'pending', attempts = greatest(attempts - 1, 0), lease_token = null, lease_expires_at = null
    where run_id = p_run_id and lease_token = p_lease_token and status = 'processing'
      and customer_id = any (p_customer_ids);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Gives failed customers a fresh set of attempts and resumes the run.
create or replace function public.retry_failed_simulation_items(p_run_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
  v_simulation_id uuid;
begin
  update public.simulation_run_items
    set status = 'pending', attempts = 0, last_error = null
    where run_id = p_run_id and status = 'failed';
  get diagnostics v_count = row_count;
  if v_count > 0 then
    update public.simulation_runs set status = 'running', completed_at = null, last_error = null
      where id = p_run_id
      returning simulation_id into v_simulation_id;
    update public.simulations set status = 'simulating' where id = v_simulation_id;
  end if;
  return v_count;
end;
$$;

-- Progress counts and running averages for a run.
create or replace function public.simulation_run_progress(p_run_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'total', count(*),
    'pending', count(*) filter (where i.status = 'pending'),
    'processing', count(*) filter (where i.status = 'processing' and i.lease_expires_at >= now()),
    'stalled', count(*) filter (where i.status = 'processing' and i.lease_expires_at < now()),
    'completed', count(*) filter (where i.status = 'completed'),
    'failed', count(*) filter (where i.status = 'failed'),
    'retried', count(*) filter (where i.attempts > 1),
    'avg_interest', (select round(avg(product_interest), 1) from public.simulation_responses where run_id = p_run_id),
    'avg_likelihood', (select round(avg(purchase_likelihood), 1) from public.simulation_responses where run_id = p_run_id)
  )
  from public.simulation_run_items i
  where i.run_id = p_run_id;
$$;

-- A simulated population is locked: re-selecting would orphan responses.
create or replace function public.save_population_selection(
  p_simulation_id uuid,
  p_analysis_id uuid,
  p_requested_size integer,
  p_seed text,
  p_algorithm_version text,
  p_criteria jsonb,
  p_breakdown jsonb,
  p_report jsonb,
  p_pool_fingerprint jsonb,
  p_members jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_selection_id uuid;
  v_count integer;
begin
  if not exists (select 1 from public.simulations where id = p_simulation_id) then
    raise exception 'Simulation not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.simulation_runs where simulation_id = p_simulation_id) then
    raise exception 'The simulation has started; its population can no longer change' using errcode = 'P0001';
  end if;

  insert into public.population_selections as ps (
    simulation_id, analysis_id, requested_size, seed, algorithm_version,
    criteria, breakdown, report, pool_fingerprint
  ) values (
    p_simulation_id, p_analysis_id, p_requested_size, p_seed, p_algorithm_version,
    p_criteria, p_breakdown, p_report, p_pool_fingerprint
  )
  on conflict (simulation_id) do update set
    analysis_id = excluded.analysis_id,
    requested_size = excluded.requested_size,
    seed = excluded.seed,
    algorithm_version = excluded.algorithm_version,
    criteria = excluded.criteria,
    breakdown = excluded.breakdown,
    report = excluded.report,
    pool_fingerprint = excluded.pool_fingerprint,
    status = 'draft',
    confirmed_at = null,
    revision = ps.revision + 1
  returning id into v_selection_id;

  delete from public.population_selection_members where selection_id = v_selection_id;

  insert into public.population_selection_members (
    selection_id, simulation_id, customer_id, population_id, segment_key, intent, position
  )
  select v_selection_id, p_simulation_id, m.customer_id, m.population_id, m.segment_key, m.intent, m.position
  from jsonb_to_recordset(p_members) as m (
    customer_id uuid, population_id uuid, segment_key text, intent text, position integer
  );

  get diagnostics v_count = row_count;

  update public.population_selections set selected_count = v_count where id = v_selection_id;

  update public.simulations
    set status = 'analysis_confirmed'
    where id = p_simulation_id and status = 'population_selected';

  return v_selection_id;
end;
$$;

grant execute on function public.refresh_simulation_run(uuid) to authenticated;
grant execute on function public.start_simulation_run(uuid, integer, integer, text, text, jsonb) to authenticated;
grant execute on function public.claim_simulation_items(uuid, integer, integer) to authenticated;
grant execute on function public.record_simulation_response(uuid, uuid, uuid, jsonb, text, jsonb) to authenticated;
grant execute on function public.fail_simulation_item(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.release_simulation_items(uuid, uuid, uuid[]) to authenticated;
grant execute on function public.retry_failed_simulation_items(uuid) to authenticated;
grant execute on function public.simulation_run_progress(uuid) to authenticated;
