-- Joining rooms, live chat and who is here.
--
-- Functions raise short codes ('not_active', 'slow_down', ...) that the app
-- turns into messages; see src/lib/errors.ts.

alter table public.room_members add column last_seen timestamptz not null default now();

-- How long someone counts as present without a ping. Browsers slow a hidden
-- tab's timers to about once a minute, so this has to allow for that.
create function public.presence_window() returns interval
language sql immutable set search_path = '' as $$ select interval '150 seconds' $$;

create function public.require_active() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_active() then raise exception 'not_active'; end if;
  return auth.uid();
end;
$$;

-- Live updates --------------------------------------------------------------

create function public.broadcast_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(
    jsonb_build_object('id', new.id, 'user_id', new.user_id, 'author_name', new.author_name,
                       'body', new.body, 'created_at', new.created_at),
    'message', 'room:' || new.room_id, true);
  return null;
end;
$$;
create trigger broadcast_message after insert on public.messages
  for each row execute function public.broadcast_message();

create function public.broadcast_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform realtime.send(
      jsonb_build_object('id', new.user_id, 'nickname',
        (select p.nickname from public.profiles p where p.id = new.user_id)),
      'join', 'room:' || new.room_id, true);
  else
    perform realtime.send(jsonb_build_object('id', old.user_id),
      'leave', 'room:' || old.room_id, true);
  end if;
  return null;
end;
$$;
create trigger broadcast_member after insert or delete on public.room_members
  for each row execute function public.broadcast_member();

create function public.broadcast_ended() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send('{}'::jsonb, 'ended', 'room:' || new.id, true);
  return null;
end;
$$;
create trigger broadcast_ended after update of ended_at on public.rooms
  for each row when (old.ended_at is null and new.ended_at is not null)
  execute function public.broadcast_ended();

-- Browsers may listen to their rooms and to their own channel. There is no
-- insert policy, so nobody can broadcast anything themselves.
create policy "listen to your rooms" on realtime.messages for select to authenticated
  using (
    extension = 'broadcast'
    and (select public.is_active())
    and (
      (select realtime.topic()) = 'user:' || (select auth.uid())
      or exists (
        select 1 from public.room_members m
        where m.user_id = (select auth.uid())
          and 'room:' || m.room_id = (select realtime.topic())
      )
    )
  );

-- Room functions ------------------------------------------------------------

create function public.list_rooms()
returns table (id uuid, name text, topic text, people bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_active();
  return query
    select r.id, r.name, r.topic,
      (select count(*) from public.room_members m
       where m.room_id = r.id and m.last_seen > now() - public.presence_window())
    from public.rooms r
    where r.kind = 'public' and r.ended_at is null
    order by 4 desc, r.name;
end;
$$;

create function public.join_room(p_room uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.require_active();
  r public.rooms;
begin
  select * into r from public.rooms where id = p_room;
  if r.id is null or (r.kind <> 'public' and not public.is_member(p_room)) then
    raise exception 'not_found';
  end if;
  insert into public.room_members (room_id, user_id) values (p_room, me)
  on conflict (room_id, user_id) do update set last_seen = now();
  return jsonb_build_object('id', r.id, 'kind', r.kind, 'name', r.name, 'topic', r.topic,
                            'match_mode', r.match_mode);
end;
$$;

create function public.room_history(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_active();
  if not public.is_member(p_room) then raise exception 'not_member'; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(m) order by m.id), '[]')
    from (
      select id, user_id, author_name, body, created_at from public.messages
      where room_id = p_room order by id desc limit 100
    ) m
  );
end;
$$;

-- Says "still here" and returns who else is. Also clears out people whose tab
-- vanished without saying goodbye, and ends a match whose other half is gone.
create function public.room_ping(p_room uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.require_active();
  r public.rooms;
begin
  update public.room_members set last_seen = now() where room_id = p_room and user_id = me;
  if not found then raise exception 'not_member'; end if;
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
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname)
                                order by m.joined_at, p.id), '[]')
      from public.room_members m join public.profiles p on p.id = m.user_id
      where m.room_id = p_room
    ));
end;
$$;

-- Leaving a match ends it for both people. Their membership stays so either
-- can still report what was said.
create function public.leave_room(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.rooms set ended_at = now()
  where id = p_room and kind = 'match' and ended_at is null and public.is_member(p_room);
  delete from public.room_members m using public.rooms r
  where m.room_id = p_room and m.user_id = auth.uid() and r.id = m.room_id and r.kind = 'public';
end;
$$;

create function public.send_message(p_room uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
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

  insert into public.messages (room_id, user_id, author_name, body, created_at)
  select p_room, me, p.nickname, text_body, clock_timestamp()
  from public.profiles p where p.id = me
  returning * into saved;
  return to_jsonb(saved) - 'room_id';
end;
$$;

-- Whether the caller may join a room's voice, and under what name.
create function public.voice_access(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  return (
    select jsonb_build_object('user_id', me, 'nickname', p.nickname, 'kind', r.kind)
    from public.rooms r
    join public.room_members m on m.room_id = r.id and m.user_id = me
    join public.profiles p on p.id = me
    where r.id = p_room and r.ended_at is null and (r.kind <> 'match' or r.match_mode = 'voice')
  );
end;
$$;

grant execute on function public.list_rooms(), public.join_room(uuid), public.room_history(uuid),
  public.room_ping(uuid), public.leave_room(uuid), public.send_message(uuid, text),
  public.voice_access(uuid) to authenticated;
