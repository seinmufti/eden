-- A message can answer another one. Only its number is kept, so a deleted message
-- doesn't live on in the answers to it.
alter table public.messages add column reply_to bigint references public.messages (id) on delete set null;
create index messages_reply_to on public.messages (reply_to) where reply_to is not null;

-- The beginning of a message, to show with an answer to it. Null if it's gone, or from someone who blocked them.
create function public.quote_message(p_room uuid, p_message bigint, p_for uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'user_id', m.user_id, 'author_name', m.author_name, 'body', left(m.body, 200))
  from public.messages m
  where m.id = p_message and m.room_id = p_room
    and not exists (select 1 from public.blocks where blocker_id = m.user_id and blocked_id = p_for);
$$;

-- The same as before, and keeps which message it answers. Until the new version is live, the app leaves the last argument out.
drop function public.send_message(uuid, text, uuid[]);
create function public.send_message(p_room uuid, p_body text, p_mentions uuid[] default null, p_reply bigint default null) returns jsonb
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
  insert into public.messages (room_id, user_id, author_name, body, created_at, mentions, reply_to)
  select p_room, me, p.nickname, text_body, clock_timestamp(), (
    select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'nickname', o.nickname) order by o.id), '[]')
    from public.room_members m join public.profiles o on o.id = m.user_id
    where m.room_id = p_room and o.id = any (p_mentions) and o.id <> me
      and strpos(text_body, '@' || o.nickname) > 0),
    (public.quote_message(p_room, p_reply, me) ->> 'id')::bigint
  from public.profiles p where p.id = me
  returning * into saved;
  update public.room_members set typing_until = null
  where room_id = p_room and user_id = me and typing_until is not null;
  return to_jsonb(saved) - 'room_id' - 'reply_to' || jsonb_build_object('reply', public.quote_message(p_room, saved.reply_to, me));
end;
$$;

-- The same as before, with the message each one answers.
create or replace function public.room_sync(p_room uuid, p_after bigint) returns jsonb
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
  r public.rooms;
  blocked_me uuid[];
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

  select coalesce(array_agg(blocker_id), '{}') into blocked_me from public.blocks where blocked_id = me;

  return jsonb_build_object(
    'ended', r.ended_at is not null,
    'vote', case when r.kind = 'public' then public.kick_vote(p_room) end,
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname,
                                                   'typing', coalesce(m.typing_until > now(), false) and p.id <> all (blocked_me),
                                                   'friendship', (
                                                     select case when f.status = 'accepted' then 'friends' when f.requester_id = me then 'sent' else 'asked' end
                                                     from public.friendships f
                                                     where (f.requester_id, f.addressee_id) in ((me, p.id), (p.id, me))))
                                order by m.joined_at, p.id), '[]')
      from public.room_members m join public.profiles p on p.id = m.user_id
      where m.room_id = p_room
    ),
    'messages', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]') from (
        (select id, user_id, author_name, body, created_at, mentions, public.quote_message(p_room, reply_to, me) as reply from public.messages
         where p_after is null and room_id = p_room
           and (user_id is null or user_id <> all (blocked_me)) order by id desc limit 100)
        union all
        (select id, user_id, author_name, body, created_at, mentions, public.quote_message(p_room, reply_to, me) as reply from public.messages
         where room_id = p_room and id > p_after
           and (user_id is null or user_id <> all (blocked_me)) order by id limit 200)
      ) x
    ),
    -- All of them every time, as an older message can be liked at any moment.
    'likes', (
      select coalesce(jsonb_agg(jsonb_build_object('id', y.message_id, 'count', y.count, 'mine', y.mine)), '[]') from (
        select l.message_id, count(*) as count, bool_or(l.user_id = me) as mine
        from public.message_likes l
        where l.message_id in (select id from public.messages where room_id = p_room order by id desc limit 300)
          and l.user_id <> all (blocked_me)
          and not exists (select 1 from public.blocks where blocker_id = me and blocked_id = l.user_id)
        group by l.message_id
      ) y
    ));
end;
$$;
