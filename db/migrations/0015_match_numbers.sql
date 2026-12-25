-- How 1-on-1 chats go, in numbers only: no names, no ids and nothing that was said.
-- Kept apart, because the chats themselves are deleted after a day.

create table public.match_numbers (
  id bigint generated always as identity primary key,
  mode public.match_mode not null,
  began_at timestamptz not null,
  seconds int not null,
  messages int not null,
  both_wrote boolean not null
);
create index match_numbers_recent on public.match_numbers (began_at);

create function public.note_match_ended() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.match_numbers (mode, began_at, seconds, messages, both_wrote)
  select new.match_mode, new.created_at, greatest(0, extract(epoch from new.ended_at - new.created_at))::int,
    count(*), count(distinct user_id) = 2
  from public.messages where room_id = new.id;
  return null;
end;
$$;
create trigger note_match_ended after update of ended_at on public.rooms
for each row when (new.kind = 'match' and old.ended_at is null and new.ended_at is not null)
execute function public.note_match_ended();

-- The ones from the last day that are still here.
insert into public.match_numbers (mode, began_at, seconds, messages, both_wrote)
select r.match_mode, r.created_at, greatest(0, extract(epoch from r.ended_at - r.created_at))::int,
  (select count(*) from public.messages where room_id = r.id),
  (select count(distinct user_id) = 2 from public.messages where room_id = r.id)
from public.rooms r
where r.kind = 'match' and r.ended_at is not null
  and (select count(*) from public.room_members where room_id = r.id) = 2;

create view public.match_days as
  select (began_at at time zone 'Asia/Baghdad')::date::text as day, mode,
    count(*)::int as chats,
    percentile_cont(0.5) within group (order by seconds)::int as typical_seconds,
    max(seconds) as longest_seconds,
    sum(messages)::int as messages,
    (count(*) filter (where both_wrote))::int as both_wrote
  from public.match_numbers group by 1, 2;

create function public.recent_matches() returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  perform public.require_admin();
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.day desc, x.mode), '[]')
    from (select * from public.match_days order by day desc, mode limit 28) x
  );
end;
$$;
