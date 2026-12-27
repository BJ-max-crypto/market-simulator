begin;

-- A trusted server provisions invited adults after checking eligibility.
create table public.founders (
  owner_id text primary key check (btrim(owner_id) <> ''),
  invited_at timestamptz not null,
  adult_confirmed_at timestamptz not null,
  run_limit integer not null check (run_limit > 0),
  unique (owner_id, run_limit)
);

create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references public.founders,
  idea_text text not null check (btrim(idea_text) <> ''),
  created_at timestamptz not null default now(),
  unique (owner_id, id)
);

create table public.runs (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  idea_id uuid not null,
  foreign key (owner_id, idea_id) references public.ideas(owner_id, id),
  unique (owner_id, id),
  run_limit integer not null,
  foreign key (owner_id, run_limit) references public.founders(owner_id, run_limit)
    on update cascade,
  slot integer not null check (slot between 1 and run_limit),
  status text not null default 'queued'
    check (status in ('queued','running','completed','failed')),
  persona_count integer not null check (persona_count between 1 and 500),
  seed bigint not null,
  engine_version text not null,
  models text[] not null check (cardinality(models) > 0),
  tokens bigint not null default 0 check (tokens >= 0),
  estimated_cost_usd numeric(16,8) not null default 0 check (estimated_cost_usd >= 0),
  created_at timestamptz not null default now()
);

-- Concurrent submissions cannot consume the same slot. Failures release it.
create unique index reserved_slots on public.runs(owner_id, slot)
  where status <> 'failed';

create table public.personas (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references public.founders,
  attributes jsonb not null check (jsonb_typeof(attributes) = 'object'),
  unique (owner_id, id)
);

create table public.responses (
  owner_id text not null,
  run_id uuid not null,
  persona_id uuid not null,
  model text not null,
  reaction text not null,
  score smallint check (score between 1 and 5),
  primary key (owner_id, run_id, persona_id, model),
  foreign key (owner_id, run_id) references public.runs(owner_id, id),
  foreign key (owner_id, persona_id) references public.personas(owner_id, id)
);

create table public.reports (
  owner_id text not null,
  run_id uuid not null,
  primary key (owner_id, run_id),
  foreign key (owner_id, run_id) references public.runs(owner_id, id),
  report jsonb not null check (
    (report->>'badge' = 'EXPERIMENTAL' and
     jsonb_typeof(report->'limits') = 'object') is true
  )
);

-- Clerk subjects are strings. Use only the verified token's subject.
do $$
declare
  t text;
begin
  foreach t in array array['founders','ideas','runs','personas','responses','reports']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert on public.%I to service_role', t);
    execute format('create policy owner_read on public.%I for select to authenticated
      using (owner_id = (select auth.jwt() ->> ''sub''))', t);
  end loop;
end $$;

grant update (status, tokens, estimated_cost_usd) on public.runs to service_role;
commit;
