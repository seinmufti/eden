-- Why a 1-on-1 chat ended, such as "Mikki left", for admins reading it later.
-- Written down as it ends, because names change and guests go.

alter table public.rooms add column ending text;

create function public.note_ending() returns trigger
language plpgsql set search_path = '' as $$
declare
  me uuid := public.me();
  my_name text;
  others text;
  gone text;
  banned text;
begin
  select string_agg(p.nickname, ' and ' order by p.nickname) filter (where p.id <> me),
    max(p.nickname) filter (where p.id = me),
    string_agg(p.nickname, ' and ' order by p.nickname) filter (where m.last_seen < now() - public.presence_window()),
    -- A ban ends the chat in the same go, so it's from this very moment.
    string_agg(p.nickname, ' and ') filter (where exists (
      select 1 from public.bans b where b.user_id = p.id and b.created_at = now()))
  into others, my_name, gone, banned
  from public.room_members m join public.profiles p on p.id = m.user_id
  where m.room_id = new.id;

  new.ending := case
    when banned is not null then banned || ' was banned'
    when my_name is not null and exists (
      select 1 from public.blocks b join public.room_members m on m.room_id = new.id and m.user_id = b.blocked_id
      where b.blocker_id = me) then my_name || ' blocked ' || others
    when gone is not null then gone || ' disconnected'
    when my_name is not null then my_name || ' left'
  end;
  return new;
end;
$$;
create trigger note_ending before update of ended_at on public.rooms
for each row when (new.kind = 'match' and old.ended_at is null and new.ended_at is not null)
execute function public.note_ending();

-- The same as before, with how it ended.
create or replace function public.match_chats(p_rooms uuid[]) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'mode', r.match_mode,
    'began_at', r.created_at,
    'seconds', extract(epoch from r.ended_at - r.created_at)::int,
    'ending', r.ending,
    'people', (
      select coalesce(jsonb_agg(p.nickname order by p.nickname, p.id), '[]')
      from public.room_members m join public.profiles p on p.id = m.user_id where m.room_id = r.id),
    'messages', (
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'author_name', m.author_name, 'body', m.body) order by m.id), '[]')
      from public.messages m where m.room_id = r.id)
  ) order by r.created_at desc, r.id), '[]')
  from public.rooms r where r.id = any (p_rooms);
$$;
