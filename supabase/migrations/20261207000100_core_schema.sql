-- Core schema: the customer database, projects, simulations, and business
-- idea analyses.

-- The customer population is the user's CSV import in public.populations: one
-- row per customer. The app never writes to it, alters it or adds policies to
-- it. It is created here only when it doesn't exist yet, for local
-- development, with the same columns as the import.
do $$
begin
  if to_regclass('public.populations') is null then
    create table public.populations (
      customer_id text,
      population_id text,
      age bigint,
      gender text,
      location text,
      occupation text,
      education text,
      annual_income text,
      personality text,
      "values" text,
      motivations text,
      interests text,
      lifestyle text,
      price_sensitivity text,
      purchase_frequency text,
      research_habits text,
      pain_points text,
      objections text,
      brand_loyalty text,
      preferred_channel text,
      decision_speed text,
      customer_summary text,
      purchase_likelihood bigint,
      product_interest bigint
    );
    alter table public.populations enable row level security;
  end if;
end;
$$;

-- All imported rows form a single population. (The import's population_id is
-- unique per row, so it identifies a row rather than a group.)
create view public.customer_populations as
select
  '00000000-0000-4000-8000-000000000001'::uuid as id,
  'imported-customers'::text as slug,
  'Customer population'::text as name,
  'Customer profiles imported into public.populations.'::text as description;

-- Read-only view of the import in the shape the app works with. `id` is a
-- stable UUID derived from the import's customer_id, so it never changes for
-- a customer. Attributes the import doesn't have are null rather than
-- guessed. The import's own product_interest and purchase_likelihood scores
-- are left out so they can't anchor simulated responses.
--
-- The view runs with its owner's privileges, so signed-in users can read the
-- customers without any policy being added to the import itself.
create view public.customer_profiles as
select
  md5('customer:' || p.customer_id)::uuid as id,
  '00000000-0000-4000-8000-000000000001'::uuid as population_id,
  p.customer_id as customer_code,
  p.customer_id as display_name,
  p.age::integer as age,
  nullif(trim(p.gender), '') as gender,
  null::text as country,
  substring(trim(p.location) from '[,[:space:]]([A-Z]{2})$') as region,
  nullif(regexp_replace(trim(p.location), '[,[:space:]]+[A-Z]{2}$', ''), '') as city,
  null::text as urbanicity,
  nullif(trim(p.occupation), '') as occupation,
  null::text as industry,
  null::text as employment_status,
  case
    when trim(p.annual_income) ~ '^\$?[0-9][0-9,]*(\.[0-9]+)?$'
      then round(replace(replace(trim(p.annual_income), '$', ''), ',', '')::numeric)::integer
  end as annual_income,
  nullif(trim(p.education), '') as education,
  null::integer as household_size,
  null::boolean as has_children,
  coalesce(
    array(
      select trim(i) from regexp_split_to_table(p.interests, '[,;]') as i where trim(i) <> ''
    ),
    '{}'
  ) as interests,
  case when nullif(trim(p."values"), '') is null then '{}'::text[] else array[trim(p."values")] end
    as personal_values,
  null::text as tech_adoption,
  case when lower(trim(p.price_sensitivity)) in ('low', 'medium', 'high')
    then lower(trim(p.price_sensitivity)) end as price_sensitivity,
  nullif(trim(p.customer_summary), '') as bio,
  nullif(trim(p.personality), '') as personality,
  nullif(trim(p.motivations), '') as motivations,
  nullif(trim(p.lifestyle), '') as lifestyle,
  nullif(trim(p.pain_points), '') as pain_points,
  nullif(trim(p.objections), '') as objections,
  nullif(trim(p.purchase_frequency), '') as purchase_frequency,
  nullif(trim(p.research_habits), '') as research_habits,
  nullif(trim(p.brand_loyalty), '') as brand_loyalty,
  nullif(trim(p.preferred_channel), '') as preferred_channel,
  nullif(trim(p.decision_speed), '') as decision_speed
from public.populations p
where nullif(trim(p.customer_id), '') is not null;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index projects_user_idx on public.projects (user_id);

create table public.simulations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  status text not null default 'draft' check (
    status in ('draft', 'analysis_ready', 'analysis_confirmed', 'population_selected')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index simulations_project_idx on public.simulations (project_id);
create index simulations_user_idx on public.simulations (user_id);

create table public.business_idea_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  simulation_id uuid not null unique references public.simulations (id) on delete cascade,
  -- What the user submitted.
  input jsonb not null,
  -- The validated analysis exactly as the model produced it.
  analysis jsonb not null,
  -- The user's corrected version. Null until the user saves edits.
  edited_analysis jsonb,
  status text not null default 'draft' check (status in ('draft', 'confirmed')),
  model text not null,
  prompt_version text not null,
  usage jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index business_idea_analyses_user_idx on public.business_idea_analyses (user_id);
create index business_idea_analyses_project_idx on public.business_idea_analyses (project_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger projects_set_updated_at before update on public.projects
  for each row execute function public.set_updated_at();
create trigger simulations_set_updated_at before update on public.simulations
  for each row execute function public.set_updated_at();
create trigger business_idea_analyses_set_updated_at before update on public.business_idea_analyses
  for each row execute function public.set_updated_at();

-- Row level security
alter table public.projects enable row level security;
alter table public.simulations enable row level security;
alter table public.business_idea_analyses enable row level security;

-- The customer database is shared, read-only reference data for signed-in users.
revoke all on public.customer_profiles, public.customer_populations from anon, authenticated;
grant select on public.customer_profiles, public.customer_populations to authenticated;

create policy "Users manage their own projects"
  on public.projects for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users manage their own simulations"
  on public.simulations for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );

create policy "Users manage their own analyses"
  on public.business_idea_analyses for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.simulations s
      where s.id = simulation_id
        and s.project_id = business_idea_analyses.project_id
        and s.user_id = (select auth.uid())
    )
  );

-- Distinct attribute values present in the customer database. Used to keep
-- AI-proposed selection criteria within values that actually exist.
create or replace function public.customer_attribute_catalog()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'total_customers', (select count(*) from public.customer_profiles),
    'populations', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'slug', p.slug, 'name', p.name,
        'customer_count', (select count(*) from public.customer_profiles c where c.population_id = p.id))
        order by p.name)
      from public.customer_populations p), '[]'::jsonb),
    'age', (select jsonb_build_object('min', min(age), 'max', max(age)) from public.customer_profiles),
    'annual_income', (select jsonb_build_object('min', min(annual_income), 'max', max(annual_income)) from public.customer_profiles),
    'genders', coalesce((select jsonb_agg(distinct gender order by gender) from public.customer_profiles where gender is not null), '[]'::jsonb),
    'countries', coalesce((select jsonb_agg(distinct country order by country) from public.customer_profiles where country is not null), '[]'::jsonb),
    'regions', coalesce((select jsonb_agg(distinct region order by region) from public.customer_profiles where region is not null), '[]'::jsonb),
    'urbanicity', coalesce((select jsonb_agg(distinct urbanicity order by urbanicity) from public.customer_profiles where urbanicity is not null), '[]'::jsonb),
    'occupations', coalesce((select jsonb_agg(distinct occupation order by occupation) from public.customer_profiles where occupation is not null), '[]'::jsonb),
    'industries', coalesce((select jsonb_agg(distinct industry order by industry) from public.customer_profiles where industry is not null), '[]'::jsonb),
    'employment_statuses', coalesce((select jsonb_agg(distinct employment_status order by employment_status) from public.customer_profiles where employment_status is not null), '[]'::jsonb),
    'education_levels', coalesce((select jsonb_agg(distinct education order by education) from public.customer_profiles where education is not null), '[]'::jsonb),
    'interests', coalesce((select jsonb_agg(distinct i order by i) from public.customer_profiles, unnest(interests) as i), '[]'::jsonb),
    'tech_adoption', coalesce((select jsonb_agg(distinct tech_adoption order by tech_adoption) from public.customer_profiles where tech_adoption is not null), '[]'::jsonb),
    'price_sensitivity', coalesce((select jsonb_agg(distinct price_sensitivity order by price_sensitivity) from public.customer_profiles where price_sensitivity is not null), '[]'::jsonb),
    'has_children', (select count(*) > 0 from public.customer_profiles where has_children is not null)
  );
$$;

-- Identifies the exact state of the customer pool, so a reproduced selection
-- can detect that the import changed since the original.
create or replace function public.customer_pool_fingerprint()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'total_customers', count(*),
    'content_hash', md5(coalesce(string_agg(to_jsonb(c)::text, '|' order by c.id), ''))
  )
  from public.customer_profiles c;
$$;

grant execute on function public.customer_pool_fingerprint() to authenticated;

grant execute on function public.customer_attribute_catalog() to authenticated;
