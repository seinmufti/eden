-- Liking someone's message.

create table public.message_likes (
  message_id bigint not null references public.messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (message_id, user_id)
);
create index message_likes_user on public.message_likes (user_id);

create function public.like_message(p_room uuid, p_message bigint, p_liked boolean) returns void
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  if not public.is_member(p_room) then raise exception 'not_member'; end if;
  if exists (select 1 from public.rooms where id = p_room and ended_at is not null) then raise exception 'ended'; end if;
  -- Not your own, and not from someone who blocked you.
  if not exists (
    select 1 from public.messages m
    where m.id = p_message and m.room_id = p_room and m.user_id is distinct from me
      and not exists (select 1 from public.blocks where blocker_id = m.user_id and blocked_id = me)
  ) then
    raise exception 'not_found';
  end if;
  if p_liked then
    insert into public.message_likes (message_id, user_id) values (p_message, me) on conflict do nothing;
  else
    delete from public.message_likes where message_id = p_message and user_id = me;
  end if;
end;
$$;

-- The same as before, with the likes on recent messages.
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
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname,
                                                   'typing', coalesce(m.typing_until > now(), false) and p.id <> all (blocked_me))
                                order by m.joined_at, p.id), '[]')
      from public.room_members m join public.profiles p on p.id = m.user_id
      where m.room_id = p_room
    ),
    'messages', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]') from (
        (select id, user_id, author_name, body, created_at from public.messages
         where p_after is null and room_id = p_room
           and (user_id is null or user_id <> all (blocked_me)) order by id desc limit 100)
        union all
        (select id, user_id, author_name, body, created_at from public.messages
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
