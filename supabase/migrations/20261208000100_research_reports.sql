-- MVP: research reports, duplicate-submission protection, and an overview
-- view for the dashboard and simulation history.

-- 1. Duplicate submissions -----------------------------------------------------------
-- The client sends one key per idea submission. A resubmitted key finds the
-- existing simulation instead of starting a second analysis.
alter table public.simulations add column submission_key uuid;
create unique index simulations_submission_key_idx on public.simulations (user_id, submission_key)
  where submission_key is not null;

alter table public.simulations drop constraint simulations_status_check;
alter table public.simulations add constraint simulations_status_check check (
  status in (
    'draft', 'analysis_ready', 'analysis_confirmed', 'population_selected',
    'simulating', 'simulation_completed', 'report_ready'
  )
);

-- 2. Research reports ----------------------------------------------------------------
-- One report per simulation. statistics holds numbers calculated by the server
-- from the stored responses; themes holds AI-grouped motivations and objections
-- with server-counted totals; narrative holds the AI's written interpretation.
create table public.research_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  simulation_id uuid not null unique references public.simulations (id) on delete cascade,
  run_id uuid not null,
  status text not null default 'generating' check (status in ('generating', 'ready', 'failed')),
  response_count integer not null default 0 check (response_count >= 0),
  statistics jsonb,
  themes jsonb,
  narrative jsonb,
  model text,
  prompt_version text not null,
  usage jsonb,
  error text,
  -- Every report summarizes AI-generated simulations, never real customer research.
  is_synthetic boolean not null default true check (is_synthetic),
  -- Only the request holding this token may finish the generation it started.
  generation_token uuid,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (run_id, simulation_id) references public.simulation_runs (id, simulation_id) on delete cascade,
  check (status <> 'ready' or (statistics is not null and themes is not null and narrative is not null))
);

create index research_reports_user_idx on public.research_reports (user_id);

create trigger research_reports_set_updated_at before update on public.research_reports
  for each row execute function public.set_updated_at();

alter table public.research_reports enable row level security;

create policy "Users read their own reports"
  on public.research_reports for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Users create reports for their own simulations"
  on public.research_reports for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.simulations s where s.id = simulation_id and s.user_id = (select auth.uid()))
  );
create policy "Users update their own reports"
  on public.research_reports for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.research_reports from anon;

-- Claims the right to generate (or regenerate) a simulation's report. Returns
-- a token, or raises when the simulation hasn't finished or a generation
-- started in the last 10 minutes is still running.
create or replace function public.begin_research_report(p_simulation_id uuid, p_prompt_version text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_run public.simulation_runs;
  v_token uuid := gen_random_uuid();
  v_claimed uuid;
begin
  select * into v_run from public.simulation_runs where simulation_id = p_simulation_id;
  if not found then
    raise exception 'Run the simulation before generating a report.' using errcode = 'P0001';
  end if;
  if v_run.status <> 'completed' then
    raise exception 'Wait for the simulation to finish before generating a report.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.simulation_responses where simulation_id = p_simulation_id) then
    raise exception 'The simulation has no responses to report on.' using errcode = 'P0001';
  end if;

  insert into public.research_reports (simulation_id, run_id, status, prompt_version, generation_token, started_at)
  values (p_simulation_id, v_run.id, 'generating', p_prompt_version, v_token, now())
  on conflict (simulation_id) do update set
    status = 'generating', run_id = excluded.run_id, prompt_version = excluded.prompt_version,
    generation_token = excluded.generation_token, started_at = now(), error = null
  where public.research_reports.status <> 'generating'
     or public.research_reports.started_at < now() - interval '10 minutes'
  returning generation_token into v_claimed;

  if v_claimed is null then
    raise exception 'A report for this simulation is already being generated.' using errcode = 'P0001';
  end if;
  return v_claimed;
end;
$$;

revoke execute on function public.begin_research_report(uuid, text) from public, anon;
grant execute on function public.begin_research_report(uuid, text) to authenticated;

-- 3. Overview for the dashboard and history -------------------------------------------
create view public.simulation_overview with (security_invoker = true) as
select
  s.id,
  s.name,
  s.status,
  s.project_id,
  p.name as project_name,
  s.created_at,
  s.updated_at,
  ps.selected_count,
  ps.status as selection_status,
  r.status as run_status,
  r.total_customers,
  agg.response_count,
  agg.avg_interest,
  agg.avg_likelihood,
  rr.status as report_status,
  rr.narrative->'final_assessment'->>'verdict' as report_verdict,
  rr.completed_at as report_completed_at
from public.simulations s
join public.projects p on p.id = s.project_id
left join public.population_selections ps on ps.simulation_id = s.id
left join public.simulation_runs r on r.simulation_id = s.id
left join public.research_reports rr on rr.simulation_id = s.id
left join lateral (
  select
    count(*)::integer as response_count,
    round(avg(x.product_interest), 1)::float8 as avg_interest,
    round(avg(x.purchase_likelihood), 1)::float8 as avg_likelihood
  from public.simulation_responses x
  where x.simulation_id = s.id
) agg on true;

revoke all on public.simulation_overview from anon, authenticated;
grant select on public.simulation_overview to authenticated;
