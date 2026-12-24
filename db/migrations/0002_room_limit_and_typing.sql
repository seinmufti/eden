-- Rooms hold a limited number of people, and show who is typing.

alter table public.room_members add column typing_until timestamptz;

-- The same as the voice limit in src/lib/livekit.ts, so everyone in a room can talk.
create function public.room_limit() returns int
language sql immutable set search_path = '' as $$ select 10 $$;

create or replace function public.list_rooms()
returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  perform public.require_active();
  return (
    select jsonb_agg(to_jsonb(x) order by x.people desc, x.name) from (
      select r.id, r.name, public.room_limit() as "limit",
        (select count(*) from public.room_members m
         where m.room_id = r.id and m.last_seen > now() - public.presence_window()) as people
      from public.rooms r where r.kind = 'public' and r.ended_at is null
    ) x
  );
end;
$$;

create or replace function public.join_room(p_room uuid) returns void
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  if not exists (select 1 from public.rooms where id = p_room and kind = 'public')
    and not public.is_member(p_room) then
    raise exception 'not_found';
  end if;
  -- One at a time, so two people can't both take the last place.
  perform pg_advisory_xact_lock(hashtextextended('join:' || p_room, 0));
  if (select count(*) from public.room_members m
      where m.room_id = p_room and m.user_id <> me
        and m.last_seen > now() - public.presence_window()) >= public.room_limit() then
    raise exception 'full';
  end if;
  insert into public.room_members (room_id, user_id) values (p_room, me)
  on conflict (room_id, user_id) do update set last_seen = now();
end;
$$;

create or replace function public.room_sync(p_room uuid, p_after bigint) returns jsonb
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
  r public.rooms;
begin
  if not public.is_member(p_room) then raise exception 'not_member'; end if;
  -- Being a little out of date is fine, and saves a write on most calls.
  update public.room_members set last_seen = now()
  where room_id = p_room and user_id = me and last_seen < now() - interval '20 seconds';
  select * into r from public.rooms where id = p_room;

  if r.kind = 'public' then
    delete from public.room_members m
    where m.room_id = p_room and m.user_id in (
      select s.user_id from public.room_members s
      where s.room_id = p_room and s.last_seen < now() - public.presence_window()
      for update skip locked
    );
  elsif r.kind = 'match' and r.ended_at is null and exists (
    select 1 from public.room_members m
    where m.room_id = p_room and m.last_seen < now() - public.presence_window()
  ) then
    update public.rooms set ended_at = now() where id = p_room and ended_at is null;
    r.ended_at := now();
  end if;

  return jsonb_build_object(
    'ended', r.ended_at is not null,
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname,
                                                   'typing', coalesce(m.typing_until > now(), false))
                                order by m.joined_at, p.id), '[]')
      from public.room_members m join public.profiles p on p.id = m.user_id
      where m.room_id = p_room
    ),
    'messages', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]') from (
        (select id, user_id, author_name, body, created_at from public.messages
         where p_after is null and room_id = p_room order by id desc limit 100)
        union all
        (select id, user_id, author_name, body, created_at from public.messages
         where room_id = p_room and id > p_after order by id limit 200)
      ) x
    ));
end;
$$;

create or replace function public.send_message(p_room uuid, p_body text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
  text_body text := btrim(p_body, E' \t\r\n');
  saved public.messages;
begin
  if text_body is null or char_length(text_body) not between 1 and 2000 then
    raise exception 'bad_message';
  end if;
  if not public.is_member(p_room) then raise exception 'not_member'; end if;
  if exists (select 1 from public.rooms where id = p_room and ended_at is not null) then
    raise exception 'ended';
  end if;

  -- One send at a time per person, so parallel requests can't beat the limit.
  perform pg_advisory_xact_lock(hashtextextended('send:' || me, 0));
  if (select count(*) from public.messages
      where user_id = me and created_at > clock_timestamp() - interval '10 seconds') >= 8 then
    raise exception 'slow_down';
  end if;

  -- Messages in a room are saved strictly in order. Otherwise someone could be
  -- shown message 6, ask for what came after it, and never see a late message 5.
  perform pg_advisory_xact_lock(hashtextextended('room:' || p_room, 0));
  insert into public.messages (room_id, user_id, author_name, body, created_at)
  select p_room, me, p.nickname, text_body, clock_timestamp()
  from public.profiles p where p.id = me
  returning * into saved;
  update public.room_members set typing_until = null
  where room_id = p_room and user_id = me and typing_until is not null;
  return to_jsonb(saved) - 'room_id';
end;
$$;

-- The app repeats this every few seconds while someone types, so it wears off
-- by itself if they stop or vanish.
create function public.set_typing(p_room uuid, p_typing boolean) returns void
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  update public.room_members
  set typing_until = case when p_typing then now() + interval '6 seconds' end
  where room_id = p_room and user_id = me;
end;
$$;
