-- Private messages between friends.

create table public.direct_messages (
  id bigint generated always as identity primary key,
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (from_id <> to_id)
);
create index direct_messages_pair on public.direct_messages (least(from_id, to_id), greatest(from_id, to_id), id);
create index direct_messages_unread on public.direct_messages (to_id, from_id) where read_at is null;
create index direct_messages_sent on public.direct_messages (from_id, created_at);

create function public.are_friends(p_one uuid, p_other uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.friendships
    where least(requester_id, addressee_id) = least(p_one, p_other)
      and greatest(requester_id, addressee_id) = greatest(p_one, p_other) and status = 'accepted');
$$;

create function public.send_direct(p_user uuid, p_body text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
  text_body text := btrim(p_body, E' \t\r\n');
  saved public.direct_messages;
begin
  if text_body is null or char_length(text_body) not between 1 and 2000 then
    raise exception 'bad_message';
  end if;
  if p_user is null or not public.are_friends(me, p_user) then raise exception 'not_friends'; end if;

  -- As in send_message: the limit holds for parallel requests, and messages are saved in order.
  perform pg_advisory_xact_lock(hashtextextended('send:' || me, 0));
  if (select count(*) from public.direct_messages
      where from_id = me and created_at > clock_timestamp() - interval '10 seconds') >= 8 then
    raise exception 'slow_down';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('direct:' || least(me, p_user) || greatest(me, p_user), 0));
  insert into public.direct_messages (from_id, to_id, body, created_at)
  values (me, p_user, text_body, clock_timestamp()) returning * into saved;
  return jsonb_build_object('id', saved.id, 'mine', true, 'body', saved.body, 'created_at', saved.created_at);
end;
$$;

-- What was written after p_after, or the last 100 messages. Showing them counts as reading them.
create function public.direct_sync(p_user uuid, p_after bigint) returns jsonb
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
  messages jsonb;
begin
  if p_user is null or not public.are_friends(me, p_user) then raise exception 'not_friends'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]') into messages from (
    select id, from_id = me as mine, body, created_at from public.direct_messages
    where least(from_id, to_id) = least(me, p_user) and greatest(from_id, to_id) = greatest(me, p_user)
      and id > coalesce(p_after, 0)
    order by id desc limit 100
  ) x;
  update public.direct_messages set read_at = now()
  where to_id = me and from_id = p_user and read_at is null
    and id <= (select max((m->>'id')::bigint) from jsonb_array_elements(messages) m);
  return messages;
end;
$$;

-- The same as before, with the newest message from each friend that wasn't read yet.
create or replace function public.my_friends() returns jsonb
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  update public.profiles set last_seen = now() where id = me and last_seen < now() - interval '20 seconds';
  return jsonb_build_object(
    'guest', not public.has_account(me),
    'friends', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.online desc, lower(x.nickname), x.id), '[]') from (
        select p.id, p.nickname, not public.has_account(p.id) as guest,
          p.last_seen > now() - interval '90 seconds' or exists (
            select 1 from public.room_members m
            where m.user_id = p.id and m.last_seen > now() - public.presence_window()) as online,
          (select jsonb_build_object('id', r.id, 'name', r.name)
           from public.room_members m join public.rooms r on r.id = m.room_id
           where m.user_id = p.id and r.kind = 'public' and m.last_seen > now() - public.presence_window()
           order by m.joined_at desc limit 1) as room,
          (select max(d.id) from public.direct_messages d
           where d.from_id = p.id and d.to_id = me and d.read_at is null) as unread
        from public.friendships f
        join public.profiles p on p.id = case when f.requester_id = me then f.addressee_id else f.requester_id end
        where f.status = 'accepted' and me in (f.requester_id, f.addressee_id)
      ) x
    ),
    'requests', (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname) order by f.created_at), '[]')
      from public.friendships f join public.profiles p on p.id = f.requester_id
      where f.addressee_id = me and f.status = 'pending'
    ),
    'sent', (
      select coalesce(jsonb_agg(f.addressee_id), '[]')
      from public.friendships f where f.requester_id = me and f.status = 'pending'
    )
  );
end;
$$;

-- The same as before, and private messages move along with the friends.
create or replace function public.start_session(p_user uuid, p_hash text, p_old_hash text) returns void
language plpgsql set search_path = '' as $$
declare
  before uuid;
begin
  delete from public.sessions where token_hash = p_old_hash returning user_id into before;
  insert into public.sessions (token_hash, user_id) values (p_hash, p_user);
  if before is null or before = p_user then return; end if;
  if public.has_account(p_user) and not public.has_account(before) then
    insert into public.friendships (requester_id, addressee_id, status, created_at)
    select case when f.requester_id = before then p_user else f.requester_id end,
      case when f.addressee_id = before then p_user else f.addressee_id end, f.status, f.created_at
    from public.friendships f
    where before in (f.requester_id, f.addressee_id) and p_user not in (f.requester_id, f.addressee_id)
      and not exists (
        select 1 from public.blocks b
        where p_user in (b.blocker_id, b.blocked_id)
          and (b.blocker_id in (f.requester_id, f.addressee_id) or b.blocked_id in (f.requester_id, f.addressee_id)))
    on conflict (least(requester_id, addressee_id), greatest(requester_id, addressee_id))
    do update set status = 'accepted' where excluded.status = 'accepted';
    update public.direct_messages set from_id = p_user where from_id = before and to_id <> p_user;
    update public.direct_messages set to_id = p_user where to_id = before and from_id <> p_user;
  end if;
  perform public.forget_gone_guest(before);
end;
$$;

-- The same as before, and forgets private messages of people who aren't friends any more.
create or replace function public.clean_up() returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.match_queue where last_seen < now() - public.presence_window();
  update public.rooms r set ended_at = now()
  where r.kind = 'match' and r.ended_at is null and exists (
    select 1 from public.room_members m
    where m.room_id = r.id and m.last_seen < now() - public.presence_window());
  delete from public.rooms
  where kind = 'match' and ended_at < now() - interval '50 hours'
    and created_at < (select review_from from public.upkeep);
  delete from public.messages m using public.rooms r
  where r.id = m.room_id and r.kind = 'public' and m.created_at < now() - interval '30 days';
  delete from public.room_members m using public.rooms r
  where r.id = m.room_id and r.kind = 'public' and m.last_seen < now() - public.presence_window();
  delete from public.email_codes where expires_at < now();
  delete from public.email_sends where sent_at < now() - interval '24 hours';
  delete from public.login_attempts where tried_at < now() - interval '15 minutes';
  delete from public.sessions where last_used < now() - public.session_idle() or created_at < now() - interval '1 year';
  delete from public.friendships where public.guest_is_gone(requester_id) or public.guest_is_gone(addressee_id);
  delete from public.direct_messages d where not exists (
    select 1 from public.friendships f
    where f.status = 'accepted' and d.from_id in (f.requester_id, f.addressee_id) and d.to_id in (f.requester_id, f.addressee_id));
  delete from public.entry_ips where seen_at < now() - interval '30 days';
  delete from public.visits where created_at < now() - interval '90 days';
  update public.bans set ip_hash = null, ip_expires_at = null where ip_expires_at < now();
end;
$$;
