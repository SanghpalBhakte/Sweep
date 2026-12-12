/* The Annual benchmark (Settings) and its per-category overrides were only kept on the
   device, so a signed-in person lost them on reload. 16.7 is the app's default. */
alter table public.profiles
  add column if not exists annual_benchmark_percent numeric not null default 16.7
    check (annual_benchmark_percent >= 0 and annual_benchmark_percent <= 100),
  add column if not exists category_annual_benchmarks jsonb not null default '{}'::jsonb;
