-- Population selection: which existing synthetic customers take part in a
-- simulation, and the criteria and seed that produced the selection.

-- One current selection per simulation. Re-running the selection replaces it
-- and increments `revision`.
create table public.population_selections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  simulation_id uuid not null unique references public.simulations (id) on delete cascade,
  analysis_id uuid references public.business_idea_analyses (id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'confirmed')),
  revision integer not null default 1,
  requested_size integer not null check (requested_size between 1 and 2000),
  selected_count integer not null default 0,
  -- Seed for the deterministic sampler. Together with `criteria` and
  -- `algorithm_version` it reproduces the same members from the same pool.
  seed text not null,
  algorithm_version text not null,
  -- Segments, shares, and filters exactly as used for this selection.
  criteria jsonb not null,
  -- Demographic breakdown of the selected members at selection time.
  breakdown jsonb not null,
  -- Per-segment requested/selected/shortfall counts and warnings.
  report jsonb not null,
  -- Size and newest profile timestamp of the customer pool when selected, so
  -- a later reproduction can tell whether the pool has changed.
  pool_fingerprint jsonb not null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, simulation_id)
);

create index population_selections_user_idx on public.population_selections (user_id);

create table public.population_selection_members (
  selection_id uuid not null,
  simulation_id uuid not null,
  customer_id uuid not null,
  population_id uuid not null,
  segment_key text not null,
  intent text not null check (intent in ('target', 'adjacent', 'skeptic', 'baseline', 'backfill')),
  position integer not null check (position >= 0),
  created_at timestamptz not null default now(),
  primary key (selection_id, customer_id),
  -- A customer can appear at most once per simulation.
  unique (simulation_id, customer_id),
  unique (selection_id, position),
  foreign key (selection_id, simulation_id)
    references public.population_selections (id, simulation_id) on delete cascade
);

create index population_selection_members_customer_idx
  on public.population_selection_members (customer_id);

create trigger population_selections_set_updated_at before update on public.population_selections
  for each row execute function public.set_updated_at();

alter table public.population_selections enable row level security;
alter table public.population_selection_members enable row level security;

create policy "Users manage their own population selections"
  on public.population_selections for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.simulations s
      where s.id = simulation_id and s.user_id = (select auth.uid())
    )
  );

create policy "Users manage members of their own selections"
  on public.population_selection_members for all to authenticated
  using (
    exists (
      select 1 from public.population_selections ps
      where ps.id = selection_id and ps.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.population_selections ps
      where ps.id = selection_id
        and ps.simulation_id = population_selection_members.simulation_id
        and ps.user_id = (select auth.uid())
    )
  );

-- Atomically replace a simulation's selection and its members. Runs with the
-- caller's privileges so row level security applies.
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

  -- customer_profiles is a view over the import, so it can't be a foreign key
  -- target. Every member must still be an existing customer in its population.
  if exists (
    select 1 from public.population_selection_members m
    where m.selection_id = v_selection_id
      and not exists (
        select 1 from public.customer_profiles c
        where c.id = m.customer_id and c.population_id = m.population_id
      )
  ) then
    raise exception 'Every selected customer must exist in the customer database' using errcode = '23503';
  end if;

  update public.population_selections set selected_count = v_count where id = v_selection_id;

  update public.simulations
    set status = 'analysis_confirmed'
    where id = p_simulation_id and status = 'population_selected';

  return v_selection_id;
end;
$$;

grant execute on function public.save_population_selection(
  uuid, uuid, integer, text, text, jsonb, jsonb, jsonb, jsonb, jsonb
) to authenticated;
