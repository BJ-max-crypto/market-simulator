-- Simulation response storage: the complete structured response and the
-- profile the model saw are kept with every response; responses can only be
-- written through record_simulation_response; and flat, RLS-respecting views
-- expose responses for retrieval and statistical aggregation.

-- 1. Complete response and profile snapshot -----------------------------------

alter table public.simulation_responses
  add column response jsonb,
  add column customer_snapshot jsonb;

update public.simulation_responses r set
  response = jsonb_build_object(
    'customer_id', r.customer_id,
    'simulation_id', r.simulation_id,
    'is_synthetic', true,
    'product_interest', r.product_interest,
    'purchase_likelihood', r.purchase_likelihood,
    'perceived_value', r.perceived_value,
    'price_reaction', r.price_reaction,
    'primary_motivation', r.primary_motivation,
    'main_objections', to_jsonb(r.main_objections),
    'perceived_problems', to_jsonb(r.perceived_problems),
    'feature_preferences', r.feature_preferences,
    'overall_reaction', r.overall_reaction,
    'reasoning', r.reasoning,
    'research_answers', r.research_answers
  ),
  customer_snapshot = (select to_jsonb(p) - 'created_at' from public.customer_profiles p where p.id = r.customer_id);

alter table public.simulation_responses
  alter column response set not null,
  alter column customer_snapshot set not null,
  -- The stored JSON is the source of truth; the typed columns are copies of it
  -- for indexing and aggregation, so they must agree.
  add constraint simulation_responses_response_complete check (
    jsonb_typeof(response) = 'object'
    and response ?& array[
      'customer_id', 'simulation_id', 'product_interest', 'purchase_likelihood', 'perceived_value',
      'price_reaction', 'primary_motivation', 'main_objections', 'perceived_problems',
      'feature_preferences', 'overall_reaction', 'reasoning', 'research_answers'
    ]
    and response->>'customer_id' = customer_id::text
    and response->>'simulation_id' = simulation_id::text
    and response->'product_interest' = to_jsonb(product_interest::integer)
    and response->'purchase_likelihood' = to_jsonb(purchase_likelihood::integer)
  ),
  add constraint simulation_responses_categories_valid check (
    perceived_value->>'rating' in ('very_low', 'low', 'moderate', 'high', 'very_high')
    and price_reaction->>'reaction' in ('too_expensive', 'expensive_but_considering', 'fair', 'good_value', 'no_price_given')
    and overall_reaction->>'sentiment' in ('very_negative', 'negative', 'neutral', 'positive', 'very_positive')
    and jsonb_typeof(feature_preferences) = 'array'
    and jsonb_typeof(research_answers) = 'array'
  ),
  add constraint simulation_responses_snapshot_matches check (
    jsonb_typeof(customer_snapshot) = 'object'
    and customer_snapshot->>'id' = customer_id::text
    and customer_snapshot->>'population_id' = population_id::text
  ),
  -- A response's run must belong to the same simulation.
  add constraint simulation_responses_run_simulation_fkey
    foreign key (run_id, simulation_id) references public.simulation_runs (id, simulation_id) on delete cascade;

comment on column public.simulation_responses.response is
  'The complete validated structured response, including customer_id and simulation_id. Source of truth for the typed columns.';
comment on column public.simulation_responses.customer_snapshot is
  'The customer profile exactly as the model saw it. customer_profiles itself is never modified.';

-- 2. Retrieval indexes ------------------------------------------------------------
-- By simulation: unique (simulation_id, customer_id) already leads with simulation_id.

drop index public.simulation_responses_customer_idx;
create index simulation_responses_customer_idx on public.simulation_responses (customer_id, created_at desc);
create index simulation_responses_population_idx on public.simulation_responses (population_id, simulation_id);
create index simulation_run_items_customer_idx on public.simulation_run_items (customer_id);

-- 3. Processing timestamps on the work queue --------------------------------------

alter table public.simulation_run_items
  add column started_at timestamptz,
  add column finished_at timestamptz;

update public.simulation_run_items i set
  started_at = case when i.status <> 'pending' or i.attempts > 0 then i.updated_at end,
  finished_at = case when i.status in ('completed', 'failed') then i.updated_at end;

create or replace function public.track_simulation_item_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'processing' and new.started_at is null then
    new.started_at := now();
  end if;
  if new.status in ('completed', 'failed') then
    if old.status is distinct from new.status then
      new.finished_at := now();
    end if;
  else
    new.finished_at := null;
  end if;
  return new;
end;
$$;

create trigger simulation_run_items_track_status before update on public.simulation_run_items
  for each row execute function public.track_simulation_item_status();

-- 4. Write path: only record_simulation_response can create responses -------------

drop policy "Users record responses for their own runs" on public.simulation_responses;
revoke all on public.simulation_responses from anon, authenticated;
grant select on public.simulation_responses to authenticated;

-- Customer profiles are shared, read-only reference data.
revoke all on public.customer_profiles, public.customer_populations from anon, authenticated;
grant select on public.customer_profiles, public.customer_populations to authenticated;

-- SECURITY DEFINER so it can write responses, which callers cannot; it checks
-- ownership and the lease itself. Stores the complete response and the
-- profile snapshot. Idempotent: a stale lease or an existing response writes nothing.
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
security definer
set search_path = ''
as $$
declare
  v_run public.simulation_runs;
  v_item public.simulation_run_items;
  v_snapshot jsonb;
  v_inserted integer;
begin
  -- Lock the run first so concurrent saves for one run queue instead of
  -- interleaving item, response and run locks in different orders.
  select * into v_run from public.simulation_runs where id = p_run_id for no key update;
  if not found or v_run.user_id is distinct from (select auth.uid()) then
    raise exception 'Simulation run not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_response) is distinct from 'object' or coalesce(trim(p_model), '') = '' then
    raise exception 'A response object and model are required' using errcode = '22023';
  end if;

  select * into v_item from public.simulation_run_items
    where run_id = p_run_id and customer_id = p_customer_id
      and status = 'processing' and lease_token = p_lease_token
    for update;
  if not found then
    return false;
  end if;

  select to_jsonb(p) - 'created_at' into v_snapshot
    from public.customer_profiles p
    where p.id = v_item.customer_id and p.population_id = v_item.population_id;

  insert into public.simulation_responses (
    user_id, run_id, simulation_id, customer_id, population_id, segment_key, intent,
    product_interest, purchase_likelihood, perceived_value, price_reaction,
    primary_motivation, main_objections, perceived_problems, feature_preferences,
    overall_reaction, reasoning, research_answers, response, customer_snapshot,
    model, prompt_version, usage, attempts
  ) values (
    v_run.user_id, v_item.run_id, v_item.simulation_id, v_item.customer_id, v_item.population_id,
    v_item.segment_key, v_item.intent,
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
    -- Server-assigned identity wins over anything in the payload.
    p_response || jsonb_build_object(
      'customer_id', v_item.customer_id,
      'simulation_id', v_item.simulation_id,
      'is_synthetic', true
    ),
    v_snapshot,
    p_model, v_run.prompt_version, p_usage, v_item.attempts
  )
  on conflict (simulation_id, customer_id) do nothing;
  get diagnostics v_inserted = row_count;

  update public.simulation_run_items
    set status = 'completed', lease_token = null, lease_expires_at = null, last_error = null
    where run_id = p_run_id and customer_id = p_customer_id;

  if v_inserted > 0 then
    update public.simulation_runs set usage = jsonb_build_object(
        'input_tokens', coalesce((usage->>'input_tokens')::bigint, 0) + coalesce((p_usage->>'input_tokens')::bigint, 0),
        'output_tokens', coalesce((usage->>'output_tokens')::bigint, 0) + coalesce((p_usage->>'output_tokens')::bigint, 0),
        'calls', coalesce((usage->>'calls')::bigint, 0) + coalesce((p_usage->>'calls')::bigint, 1)
      )
      where id = p_run_id;
  end if;

  perform public.refresh_simulation_run(p_run_id);
  return v_inserted > 0;
end;
$$;

revoke execute on function public.record_simulation_response(uuid, uuid, uuid, jsonb, text, jsonb) from public, anon;
grant execute on function public.record_simulation_response(uuid, uuid, uuid, jsonb, text, jsonb) to authenticated;

-- 5. Read views -----------------------------------------------------------------------
-- security_invoker: each view runs with the caller's permissions, so the
-- base tables' RLS limits every row to the caller's own simulations.

-- Every selected customer with its processing status and, once done, its response.
create view public.simulation_customer_results with (security_invoker = true) as
select
  i.simulation_id,
  i.run_id,
  i.customer_id,
  i.population_id,
  i.segment_key,
  i.intent,
  i.position,
  i.status as processing_status,
  i.attempts,
  i.last_error,
  i.started_at,
  i.finished_at,
  i.updated_at,
  r.id as response_id,
  r.created_at as response_created_at,
  r.model,
  r.prompt_version
from public.simulation_run_items i
left join public.simulation_responses r
  on r.simulation_id = i.simulation_id and r.customer_id = i.customer_id;

-- One flat row per response with typed scores, categories and the customer's
-- attributes at simulation time: the input for statistical aggregation.
create view public.simulation_response_facts with (security_invoker = true) as
select
  r.id as response_id,
  r.simulation_id,
  r.run_id,
  r.customer_id,
  r.population_id,
  r.segment_key,
  r.intent,
  r.product_interest,
  r.purchase_likelihood,
  r.perceived_value->>'rating' as value_rating,
  r.price_reaction->>'reaction' as price_reaction,
  r.price_reaction->>'willingness_to_pay' as willingness_to_pay,
  r.overall_reaction->>'sentiment' as sentiment,
  cardinality(r.main_objections) as objection_count,
  cardinality(r.perceived_problems) as problem_count,
  (r.customer_snapshot->>'age')::integer as age,
  r.customer_snapshot->>'gender' as gender,
  r.customer_snapshot->>'country' as country,
  r.customer_snapshot->>'region' as region,
  r.customer_snapshot->>'city' as city,
  r.customer_snapshot->>'urbanicity' as urbanicity,
  r.customer_snapshot->>'occupation' as occupation,
  r.customer_snapshot->>'industry' as industry,
  r.customer_snapshot->>'employment_status' as employment_status,
  (r.customer_snapshot->>'annual_income')::integer as annual_income,
  r.customer_snapshot->>'education' as education,
  (r.customer_snapshot->>'household_size')::integer as household_size,
  (r.customer_snapshot->>'has_children')::boolean as has_children,
  r.customer_snapshot->>'tech_adoption' as tech_adoption,
  r.customer_snapshot->>'price_sensitivity' as price_sensitivity,
  r.is_synthetic,
  r.model,
  r.prompt_version,
  r.created_at
from public.simulation_responses r;

-- One row per (response, feature) preference.
create view public.simulation_response_features with (security_invoker = true) as
select
  r.id as response_id,
  r.simulation_id,
  r.customer_id,
  r.population_id,
  r.segment_key,
  f->>'feature' as feature,
  f->>'preference' as preference,
  f->>'comment' as comment
from public.simulation_responses r
cross join lateral jsonb_array_elements(r.feature_preferences) f;

-- One row per (response, research question) answer, with the question text
-- from the run's frozen idea.
create view public.simulation_response_answers with (security_invoker = true) as
select
  r.id as response_id,
  r.simulation_id,
  r.customer_id,
  r.population_id,
  r.segment_key,
  a.value->>'question_id' as question_id,
  q.value->>'question' as question,
  q.value->>'category' as question_category,
  a.value->>'answer' as answer
from public.simulation_responses r
join public.simulation_runs run on run.id = r.run_id
cross join lateral jsonb_array_elements(r.research_answers) a
left join lateral jsonb_array_elements(run.idea_snapshot->'researchQuestions') q
  on q.value->>'id' = a.value->>'question_id';

revoke all on public.simulation_customer_results, public.simulation_response_facts,
  public.simulation_response_features, public.simulation_response_answers from anon, authenticated;
grant select on public.simulation_customer_results, public.simulation_response_facts,
  public.simulation_response_features, public.simulation_response_answers to authenticated;
