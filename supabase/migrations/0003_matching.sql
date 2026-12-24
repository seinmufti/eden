-- Random 1-on-1 matching.

-- Joins the queue or, if someone suitable is waiting, pairs with them. Call it
-- every few seconds while waiting: each call also says "still here".
-- Returns the room, or null to keep waiting.
create function public.find_match(p_mode public.match_mode, p_interests text[] default '{}')
returns uuid
language plpgsql security definer set search_path = '' as $$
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
    -- Don't hand back someone either of you just left.
    and not exists (
      select 1 from public.rooms r
      join public.room_members a on a.room_id = r.id and a.user_id = me
      join public.room_members b on b.room_id = r.id and b.user_id = q.user_id
      where r.kind = 'match' and r.ended_at > now() - interval '2 minutes')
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
  perform realtime.send(jsonb_build_object('room', room), 'matched', 'user:' || partner, true);
  return room;
end;
$$;

-- Returns a match that landed at the same moment, so the app can end it too.
create function public.stop_matching() returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('eden:matching', 0));
  delete from public.match_queue where user_id = auth.uid();
  return (
    select r.id from public.rooms r
    join public.room_members m on m.room_id = r.id and m.user_id = auth.uid()
    where r.kind = 'match' and r.ended_at is null
    order by r.created_at desc limit 1
  );
end;
$$;


grant execute on function public.find_match(public.match_mode, text[]), public.stop_matching()
  to authenticated;
