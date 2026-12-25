-- Guests can have friends too, until they log out or make an account to keep them.

-- Friends, requests to answer and requests sent, and who of them is a guest. The app
-- repeats this while open, which is also what makes someone show as online.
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
           order by m.joined_at desc limit 1) as room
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

-- Asks someone you are in a room with. If they already asked you, you're friends.
-- New guests are free to make, so they can ask fewer people.
create or replace function public.add_friend(p_user uuid, p_room uuid) returns void
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  if p_user = me or not public.is_member(p_room)
    or not exists (select 1 from public.room_members where room_id = p_room and user_id = p_user) then
    raise exception 'not_found';
  end if;
  if exists (select 1 from public.blocks where blocker_id = me and blocked_id = p_user) then
    raise exception 'you_blocked_them';
  end if;
  -- They aren't told, and neither is the person they blocked.
  if exists (select 1 from public.blocks where blocker_id = p_user and blocked_id = me) then return; end if;

  perform pg_advisory_xact_lock(hashtextextended('friends:' || least(me, p_user) || greatest(me, p_user), 0));
  update public.friendships set status = 'accepted' where requester_id = p_user and addressee_id = me;
  if found then return; end if;
  if (select count(*) from public.friendships
      where requester_id = me and status = 'pending' and created_at > now() - interval '1 day')
    >= (case when public.has_account(me) then 30 else 10 end) then
    raise exception 'many_requests';
  end if;
  insert into public.friendships (requester_id, addressee_id) values (me, p_user) on conflict do nothing;
end;
$$;

-- Nobody can come back as this guest: no browser is logged in as them any more.
create function public.guest_is_gone(p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select not public.has_account(p_user) and not exists (select 1 from public.sessions where user_id = p_user);
$$;

create function public.forget_gone_guest(p_user uuid) returns void
language sql set search_path = '' as $$
  delete from public.friendships
  where p_user in (requester_id, addressee_id) and public.guest_is_gone(p_user);
$$;

-- Replaces the browser's earlier session, if it had one. A guest who logs in to an
-- account they already had takes their friends along.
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
  end if;
  perform public.forget_gone_guest(before);
end;
$$;

create or replace function public.end_session(p_hash text) returns void
language plpgsql set search_path = '' as $$
declare
  who uuid;
begin
  delete from public.sessions where token_hash = p_hash returning user_id into who;
  perform public.forget_gone_guest(who);
end;
$$;

-- The same as before, and forgets friends who were guests and are gone.
create or replace function public.clean_up() returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.match_queue where last_seen < now() - public.presence_window();
  update public.rooms r set ended_at = now()
  where r.kind = 'match' and r.ended_at is null and exists (
    select 1 from public.room_members m
    where m.room_id = r.id and m.last_seen < now() - public.presence_window());
  delete from public.rooms where kind = 'match' and ended_at < now() - interval '24 hours';
  delete from public.messages m using public.rooms r
  where r.id = m.room_id and (
    (r.kind = 'match' and m.created_at < now() - interval '24 hours')
    or (r.kind = 'public' and m.created_at < now() - interval '30 days'));
  delete from public.room_members m using public.rooms r
  where r.id = m.room_id and r.kind = 'public' and m.last_seen < now() - public.presence_window();
  delete from public.email_codes where expires_at < now();
  delete from public.email_sends where sent_at < now() - interval '24 hours';
  delete from public.login_attempts where tried_at < now() - interval '15 minutes';
  delete from public.sessions where last_used < now() - public.session_idle() or created_at < now() - interval '1 year';
  delete from public.friendships where public.guest_is_gone(requester_id) or public.guest_is_gone(addressee_id);
  delete from public.entry_ips where seen_at < now() - interval '30 days';
  delete from public.visits where created_at < now() - interval '90 days';
  update public.bans set ip_hash = null, ip_expires_at = null where ip_expires_at < now();
end;
$$;
