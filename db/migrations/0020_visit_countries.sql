-- Which country each visit came from, to compare ads shown in different places.

alter table public.visits add column country text check (country ~ '^[A-Z]{2}$');

drop function public.count_visit(uuid, boolean);
create function public.count_visit(p_id uuid, p_from_meta boolean, p_country text default null) returns void
language plpgsql set search_path = '' as $$
begin
  -- Anyone can call this, so a flood must not fill the database.
  if (select count(*) from public.visits where created_at > now() - interval '1 minute') >= 600 then return; end if;
  insert into public.visits (id, from_meta, country) values (p_id, p_from_meta, p_country)
  on conflict (id) do update set from_meta = true where excluded.from_meta and not public.visits.from_meta;
end;
$$;

-- Only visits from Facebook and Instagram. Someone came back if they were around 12 hours or more after entering.
create function public.recent_countries() returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  perform public.require_admin();
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.day desc, x.visits desc, x.country), '[]')
    from (
      select (v.created_at at time zone 'Asia/Baghdad')::date::text as day, v.country,
        count(*)::int as visits, count(v.entered_at)::int as entered, count(v.joined_at)::int as joined,
        count(v.matched_at)::int as matched, count(v.wrote_at)::int as wrote,
        (count(*) filter (where p.last_seen >= v.entered_at + interval '12 hours'))::int as came_back
      from public.visits v left join public.profiles p on p.id = v.user_id
      where v.from_meta and v.country is not null
      group by 1, 2 order by day desc, visits desc, v.country limit 40
    ) x
  );
end;
$$;
