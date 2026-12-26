-- Two people are only kept apart for ten minutes when one of them pressed Next or Stop.
-- After a closed tab or a lost connection they can meet again straight away.

alter table public.rooms add column left_on_purpose boolean not null default false;
update public.rooms set left_on_purpose = true
where kind = 'match' and ended_at > now() - interval '10 minutes' and ending not like '% disconnected';

-- The same as before, for the Next button and for leaving a topic room.
create or replace function public.leave_room(p_room uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update public.rooms set ended_at = now(), left_on_purpose = true
  where id = p_room and kind = 'match' and ended_at is null and public.is_member(p_room);
  delete from public.room_members m using public.rooms r
  where m.room_id = p_room and m.user_id = public.me() and r.id = m.room_id and r.kind = 'public';
end;
$$;

-- For a tab that closes or reloads. It ends a match too, but not on purpose.
create function public.close_room(p_room uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update public.rooms set ended_at = now()
  where id = p_room and kind = 'match' and ended_at is null and public.is_member(p_room);
  perform public.leave_room(p_room);
end;
$$;

-- The same as before, for the Stop button.
create or replace function public.stop_matching() returns void
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('eden:matching', 0));
  delete from public.match_queue where user_id = public.me();
  update public.rooms r set ended_at = now(), left_on_purpose = true
  where r.kind = 'match' and r.ended_at is null
    and exists (select 1 from public.room_members where room_id = r.id and user_id = public.me());
end;
$$;

create or replace function public.find_match(p_mode public.match_mode, p_interests text[] default '{}')
returns uuid
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
  wanted text[];
  partner uuid;
  room uuid;
begin
  select coalesce(array_agg(tag), '{}') into wanted from (
    select distinct left(lower(btrim(t)), 24) as tag
    from unnest(p_interests) t where btrim(t) <> '' limit 5
  ) tags;

  -- One pairing at a time. A single lock covers both modes because a person
  -- switching modes in a second tab could otherwise be paired twice.
  perform pg_advisory_xact_lock(hashtextextended('eden:matching', 0));

  -- Someone may have picked us since the last call.
  select r.id into room from public.rooms r
  join public.room_members m on m.room_id = r.id and m.user_id = me
  where r.kind = 'match' and r.ended_at is null
  order by r.created_at desc limit 1;
  if room is not null then
    if (select match_mode from public.rooms where id = room) = p_mode then return room; end if;
    update public.rooms set ended_at = now() where id = room;
    room := null;
  end if;

  delete from public.match_queue where last_seen < now() - public.presence_window();

  select q.user_id into partner
  from public.match_queue q
  where q.mode = p_mode and q.user_id <> me
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = me and b.blocked_id = q.user_id)
         or (b.blocker_id = q.user_id and b.blocked_id = me))
    and not exists (
      select 1 from public.bans b
      where b.user_id = q.user_id and (b.expires_at is null or b.expires_at > now()))
    -- Don't hand back someone either of you left on purpose, by text or voice.
    and not exists (
      select 1 from public.rooms r
      join public.room_members a on a.room_id = r.id and a.user_id = me
      join public.room_members b on b.room_id = r.id and b.user_id = q.user_id
      where r.kind = 'match' and r.left_on_purpose and r.ended_at > now() - interval '10 minutes')
  order by q.interests && wanted desc, q.joined_at
  limit 1;

  if partner is null then
    insert into public.match_queue (user_id, mode, interests) values (me, p_mode, wanted)
    on conflict (user_id) do update set
      joined_at = case when match_queue.mode = excluded.mode then match_queue.joined_at else now() end,
      mode = excluded.mode, interests = excluded.interests, last_seen = now();
    return null;
  end if;

  delete from public.match_queue where user_id in (me, partner);
  insert into public.rooms (kind, match_mode) values ('match', p_mode) returning id into room;
  insert into public.room_members (room_id, user_id) values (room, me), (room, partner);
  return room;
end;
$$;
