-- 0003: rate limits for our own /api functions. Kept in the database, because serverless functions share no memory.
-- Safe for existing data: only adds a table and a function. Run after 0002.
-- To undo: drop function public.hit_rate_limit(text, int, int); drop table public.rate_limits;

begin;

create table if not exists public.rate_limits (
  bucket text not null,               -- e.g. 'checkout:user:<id>' or 'order:ip:<hashed address>'. Never a raw IP address.
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (bucket, window_start)
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;
grant all on public.rate_limits to service_role;

-- Counts one request. Returns 0 when it is allowed, otherwise the number of seconds to wait. Atomic: one statement.
create or replace function public.hit_rate_limit(p_bucket text, p_max int, p_window_seconds int) returns int
language plpgsql security definer set search_path = '' as $$
declare
  w timestamptz;
  n int;
begin
  if p_bucket is null or length(p_bucket) not between 1 and 200 or p_max < 1 or p_window_seconds not between 1 and 86400 then
    raise exception 'Bad rate limit request.';
  end if;
  w := to_timestamp(floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds);
  insert into public.rate_limits as r (bucket, window_start, hits) values (p_bucket, w, 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning r.hits into n;
  -- Now and then, clear out old windows.
  if random() < 0.02 then
    delete from public.rate_limits where window_start < clock_timestamp() - interval '2 days';
  end if;
  if n > p_max then
    return greatest(1, ceil(extract(epoch from (w + make_interval(secs => p_window_seconds) - clock_timestamp())))::int);
  end if;
  return 0;
end $$;
revoke execute on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, int, int) to service_role;

commit;
