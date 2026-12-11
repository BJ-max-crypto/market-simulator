-- Clerk user ids are text (user_...), not Supabase auth uuids. Ownership is the
-- session token subject, which is a uuid string for local Supabase sign-in and
-- a Clerk id once Clerk is the sign-in provider.

create or replace function public.requesting_user_id()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select nullif(auth.jwt() ->> 'sub', '');
$$;

revoke all on function public.requesting_user_id() from public, anon;
grant execute on function public.requesting_user_id() to authenticated;

-- Policies pin the column type. Drop them before user_id changes from uuid to text.
drop policy if exists "Users manage their own projects" on public.projects;
drop policy if exists "Users manage their own simulations" on public.simulations;
drop policy if exists "Users manage their own analyses" on public.business_idea_analyses;
drop policy if exists "Users manage their own population selections" on public.population_selections;
drop policy if exists "Users manage members of their own selections" on public.population_selection_members;
drop policy if exists "Users read their own simulation runs" on public.simulation_runs;
drop policy if exists "Users create runs for their own simulations" on public.simulation_runs;
drop policy if exists "Users update their own simulation runs" on public.simulation_runs;
drop policy if exists "Users read their own run items" on public.simulation_run_items;
drop policy if exists "Users create items for their own runs" on public.simulation_run_items;
drop policy if exists "Users update their own run items" on public.simulation_run_items;
drop policy if exists "Users read their own simulation responses" on public.simulation_responses;
drop policy if exists "Users record responses for their own runs" on public.simulation_responses;
drop policy if exists "Users read their own reports" on public.research_reports;
drop policy if exists "Users create reports for their own simulations" on public.research_reports;
drop policy if exists "Users update their own reports" on public.research_reports;

do $$
declare
  t text;
begin
  foreach t in array array[
    'projects', 'simulations', 'business_idea_analyses', 'population_selections',
    'simulation_runs', 'simulation_run_items', 'simulation_responses', 'research_reports'
  ]
  loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_user_id_fkey');
    execute format('alter table public.%I alter column user_id drop default', t);
    execute format('alter table public.%I alter column user_id type text using user_id::text', t);
    execute format('alter table public.%I alter column user_id set default public.requesting_user_id()', t);
  end loop;
end;
$$;

create policy "Users manage their own projects"
  on public.projects for all to authenticated
  using (user_id = (select public.requesting_user_id()))
  with check (user_id = (select public.requesting_user_id()));

create policy "Users manage their own simulations"
  on public.simulations for all to authenticated
  using (user_id = (select public.requesting_user_id()))
  with check (
    user_id = (select public.requesting_user_id())
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select public.requesting_user_id())
    )
  );

create policy "Users manage their own analyses"
  on public.business_idea_analyses for all to authenticated
  using (user_id = (select public.requesting_user_id()))
  with check (
    user_id = (select public.requesting_user_id())
    and exists (
      select 1 from public.simulations s
      where s.id = simulation_id
        and s.project_id = business_idea_analyses.project_id
        and s.user_id = (select public.requesting_user_id())
    )
  );

create policy "Users manage their own population selections"
  on public.population_selections for all to authenticated
  using (user_id = (select public.requesting_user_id()))
  with check (
    user_id = (select public.requesting_user_id())
    and exists (
      select 1 from public.simulations s
      where s.id = simulation_id and s.user_id = (select public.requesting_user_id())
    )
  );

create policy "Users manage members of their own selections"
  on public.population_selection_members for all to authenticated
  using (
    exists (
      select 1 from public.population_selections ps
      where ps.id = selection_id and ps.user_id = (select public.requesting_user_id())
    )
  )
  with check (
    exists (
      select 1 from public.population_selections ps
      where ps.id = selection_id
        and ps.simulation_id = population_selection_members.simulation_id
        and ps.user_id = (select public.requesting_user_id())
    )
  );

create policy "Users read their own simulation runs"
  on public.simulation_runs for select to authenticated
  using (user_id = (select public.requesting_user_id()));
create policy "Users create runs for their own simulations"
  on public.simulation_runs for insert to authenticated
  with check (
    user_id = (select public.requesting_user_id())
    and exists (select 1 from public.simulations s where s.id = simulation_id and s.user_id = (select public.requesting_user_id()))
  );
create policy "Users update their own simulation runs"
  on public.simulation_runs for update to authenticated
  using (user_id = (select public.requesting_user_id()))
  with check (user_id = (select public.requesting_user_id()));

create policy "Users read their own run items"
  on public.simulation_run_items for select to authenticated
  using (user_id = (select public.requesting_user_id()));
create policy "Users create items for their own runs"
  on public.simulation_run_items for insert to authenticated
  with check (
    user_id = (select public.requesting_user_id())
    and exists (select 1 from public.simulation_runs r where r.id = run_id and r.user_id = (select public.requesting_user_id()))
  );
create policy "Users update their own run items"
  on public.simulation_run_items for update to authenticated
  using (user_id = (select public.requesting_user_id()))
  with check (user_id = (select public.requesting_user_id()));

create policy "Users read their own simulation responses"
  on public.simulation_responses for select to authenticated
  using (user_id = (select public.requesting_user_id()));
create policy "Users record responses for their own runs"
  on public.simulation_responses for insert to authenticated
  with check (
    user_id = (select public.requesting_user_id())
    and exists (select 1 from public.simulation_runs r where r.id = run_id and r.user_id = (select public.requesting_user_id()))
  );

create policy "Users read their own reports"
  on public.research_reports for select to authenticated
  using (user_id = (select public.requesting_user_id()));
create policy "Users create reports for their own simulations"
  on public.research_reports for insert to authenticated
  with check (
    user_id = (select public.requesting_user_id())
    and exists (select 1 from public.simulations s where s.id = simulation_id and s.user_id = (select public.requesting_user_id()))
  );
create policy "Users update their own reports"
  on public.research_reports for update to authenticated
  using (user_id = (select public.requesting_user_id()))
  with check (user_id = (select public.requesting_user_id()));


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
  if not found or v_run.user_id is distinct from public.requesting_user_id() then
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
