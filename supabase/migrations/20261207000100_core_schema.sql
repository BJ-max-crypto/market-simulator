-- Core schema: synthetic customer database, projects, simulations, and
-- business idea analyses.

create table public.populations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  created_at timestamptz not null default now()
);

-- Synthetic customer profiles. `id` is the customer's permanent ID and never
-- changes once a profile is created.
create table public.customer_profiles (
  id uuid primary key default gen_random_uuid(),
  population_id uuid not null references public.populations (id) on delete restrict,
  display_name text not null,
  age integer not null check (age between 16 and 100),
  gender text not null,
  country text not null,
  region text not null,
  city text not null,
  urbanicity text not null check (urbanicity in ('urban', 'suburban', 'rural')),
  occupation text not null,
  industry text not null,
  employment_status text not null,
  annual_income integer not null check (annual_income >= 0),
  education text not null,
  household_size integer not null check (household_size >= 1),
  has_children boolean not null,
  interests text[] not null default '{}',
  personal_values text[] not null default '{}',
  tech_adoption text not null check (
    tech_adoption in ('innovator', 'early_adopter', 'early_majority', 'late_majority', 'laggard')
  ),
  price_sensitivity text not null check (price_sensitivity in ('low', 'medium', 'high')),
  bio text,
  created_at timestamptz not null default now(),
  -- Lets selection members reference (customer, population) as a pair so the
  -- stored population ID can never drift from the profile's.
  unique (id, population_id)
);

create index customer_profiles_population_idx on public.customer_profiles (population_id);
create index customer_profiles_age_idx on public.customer_profiles (age);
create index customer_profiles_income_idx on public.customer_profiles (annual_income);
create index customer_profiles_country_region_idx on public.customer_profiles (country, region);
create index customer_profiles_occupation_idx on public.customer_profiles (occupation);
create index customer_profiles_industry_idx on public.customer_profiles (industry);
create index customer_profiles_interests_idx on public.customer_profiles using gin (interests);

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
alter table public.populations enable row level security;
alter table public.customer_profiles enable row level security;
alter table public.projects enable row level security;
alter table public.simulations enable row level security;
alter table public.business_idea_analyses enable row level security;

-- The synthetic customer database is shared, read-only reference data.
create policy "Authenticated users can read populations"
  on public.populations for select to authenticated using (true);
create policy "Authenticated users can read customer profiles"
  on public.customer_profiles for select to authenticated using (true);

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
      from public.populations p), '[]'::jsonb),
    'age', (select jsonb_build_object('min', min(age), 'max', max(age)) from public.customer_profiles),
    'annual_income', (select jsonb_build_object('min', min(annual_income), 'max', max(annual_income)) from public.customer_profiles),
    'genders', coalesce((select jsonb_agg(distinct gender order by gender) from public.customer_profiles), '[]'::jsonb),
    'countries', coalesce((select jsonb_agg(distinct country order by country) from public.customer_profiles), '[]'::jsonb),
    'regions', coalesce((select jsonb_agg(distinct region order by region) from public.customer_profiles), '[]'::jsonb),
    'urbanicity', coalesce((select jsonb_agg(distinct urbanicity order by urbanicity) from public.customer_profiles), '[]'::jsonb),
    'occupations', coalesce((select jsonb_agg(distinct occupation order by occupation) from public.customer_profiles), '[]'::jsonb),
    'industries', coalesce((select jsonb_agg(distinct industry order by industry) from public.customer_profiles), '[]'::jsonb),
    'employment_statuses', coalesce((select jsonb_agg(distinct employment_status order by employment_status) from public.customer_profiles), '[]'::jsonb),
    'education_levels', coalesce((select jsonb_agg(distinct education order by education) from public.customer_profiles), '[]'::jsonb),
    'interests', coalesce((select jsonb_agg(distinct i order by i) from public.customer_profiles, unnest(interests) as i), '[]'::jsonb),
    'tech_adoption', coalesce((select jsonb_agg(distinct tech_adoption order by tech_adoption) from public.customer_profiles), '[]'::jsonb),
    'price_sensitivity', coalesce((select jsonb_agg(distinct price_sensitivity order by price_sensitivity) from public.customer_profiles), '[]'::jsonb)
  );
$$;

grant execute on function public.customer_attribute_catalog() to authenticated;
