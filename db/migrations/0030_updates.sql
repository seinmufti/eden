-- Set while Stroll is being updated, so everyone sees a screen that says so.
alter table public.upkeep add column updating_until timestamptz;

-- How many seconds the update still takes, or null when there is none.
create function public.update_left() returns int
language sql stable set search_path = '' as $$
  select ceil(extract(epoch from updating_until - now()))::int from public.upkeep where updating_until > now();
$$;
