-- How many people are here. The front page shows it too, so it needs no caller
-- and gives away nothing but the number.
create function public.online_count() returns bigint
language sql stable set search_path = '' as $$
  select count(*) from (
    select id from public.profiles where last_seen > now() - interval '90 seconds'
    union select user_id from public.room_members where last_seen > now() - public.presence_window()
    union select user_id from public.match_queue where last_seen > now() - public.presence_window()
  ) everyone;
$$;

create or replace function public.live_now() returns jsonb
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  update public.profiles set last_seen = now() where id = me and last_seen < now() - interval '20 seconds';
  return jsonb_build_object(
    'online', public.online_count(),
    'matches', public.match_counts(),
    'rooms', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.people desc, x.name), '[]') from (
        select r.id, r.name, public.room_limit() as "limit", count(m.user_id) as people,
          -- People you blocked still take up a place, but aren't named.
          coalesce(jsonb_agg(p.nickname order by m.joined_at, p.id) filter (
            where p.id is not null and not exists (
              select 1 from public.blocks b where b.blocker_id = me and b.blocked_id = p.id)), '[]') as names
        from public.rooms r
        left join public.room_members m
          on m.room_id = r.id and m.last_seen > now() - public.presence_window()
        left join public.profiles p on p.id = m.user_id
        where r.kind = 'public' and r.ended_at is null
        group by r.id
      ) x
    )
  );
end;
$$;
