-- Accounts by email code, and friends between people who have one.

alter table public.profiles add column last_seen timestamptz not null default now();

create table public.accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  email text not null unique check (email = lower(email) and char_length(email) <= 254),
  created_at timestamptz not null default now()
);

-- One live code per address. Only a keyed hash of the code is kept.
create table public.email_codes (
  email text primary key,
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null
);

create table public.email_sends (
  id bigint generated always as identity primary key,
  email text not null,
  ip_hash text,
  sent_at timestamptz not null default now()
);
create index email_sends_recent on public.email_sends (sent_at);

create or replace function public.my_status() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'nickname', p.nickname,
    'is_admin', p.is_admin,
    'email', (select a.email from public.accounts a where a.user_id = p.id),
    'ban', (
      select jsonb_build_object('reason', b.reason, 'expires_at', b.expires_at)
      from public.bans b
      where b.user_id = p.id and (b.expires_at is null or b.expires_at > now())
      order by b.expires_at desc nulls first
      limit 1
    )
  )
  from public.profiles p where p.id = public.me();
$$;

-- Saves a code that is about to be emailed. Returns 'ok', 'slow_down' (too many
-- for this address or visitor) or 'busy' (near the email service's daily limit).
create function public.start_email_code(p_email text, p_hash text, p_ip_hash text) returns text
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('eden:email-codes', 0));
  if exists (select 1 from public.email_sends where email = p_email and sent_at > now() - interval '45 seconds')
    or (select count(*) from public.email_sends where email = p_email and sent_at > now() - interval '1 hour') >= 5
    or (select count(*) from public.email_sends where ip_hash = p_ip_hash and sent_at > now() - interval '1 hour') >= 10 then
    return 'slow_down';
  end if;
  if (select count(*) from public.email_sends where sent_at > now() - interval '24 hours') >= 95 then
    return 'busy';
  end if;
  insert into public.email_sends (email, ip_hash) values (p_email, p_ip_hash);
  insert into public.email_codes (email, code_hash, expires_at) values (p_email, p_hash, now() + interval '10 minutes')
  on conflict (email) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0;
  return 'ok';
end;
$$;

-- Checks a code. Someone with an account is logged in. Otherwise the guest in
-- this browser is turned into an account, or a new person is made, which needs
-- a nickname: 'new' asks for one and leaves the code usable.
-- Returns {result: ok | wrong | new | banned | busy, user}.
create function public.finish_email(p_email text, p_hash text, p_current uuid, p_new uuid, p_nickname text, p_ip_hash text)
returns jsonb
language plpgsql set search_path = '' as $$
declare
  saved public.email_codes;
  who uuid;
  entered text;
begin
  select * into saved from public.email_codes where email = p_email for update;
  if not found or saved.expires_at < now() or saved.attempts >= 5 then
    return jsonb_build_object('result', 'wrong');
  end if;
  if saved.code_hash <> p_hash then
    update public.email_codes set attempts = attempts + 1 where email = p_email;
    return jsonb_build_object('result', 'wrong');
  end if;

  select user_id into who from public.accounts where email = p_email;
  if who is null then
    select id into who from public.profiles p
    where p.id = p_current and not exists (select 1 from public.accounts where user_id = p.id);
    if who is not null then
      if exists (select 1 from public.bans where user_id = who and (expires_at is null or expires_at > now())) then
        return jsonb_build_object('result', 'banned');
      end if;
    elsif p_nickname is null then
      return jsonb_build_object('result', 'new');
    else
      entered := public.enter_eden(p_new, p_nickname, p_ip_hash);
      if entered <> 'ok' then return jsonb_build_object('result', entered); end if;
      who := p_new;
    end if;
    insert into public.accounts (user_id, email) values (who, p_email);
  end if;
  delete from public.email_codes where email = p_email;
  return jsonb_build_object('result', 'ok', 'user', who);
end;
$$;

-- Friends -------------------------------------------------------------------

create function public.has_account(p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.accounts where user_id = p_user);
$$;

-- Friends, requests to answer and requests sent. Null for guests. The app
-- repeats this while open, which is also what makes someone show as online.
create function public.my_friends() returns jsonb
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  if not public.has_account(me) then return null; end if;
  update public.profiles set last_seen = now() where id = me and last_seen < now() - interval '20 seconds';
  return jsonb_build_object(
    'friends', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.online desc, lower(x.nickname), x.id), '[]') from (
        select p.id, p.nickname,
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
create function public.add_friend(p_user uuid, p_room uuid) returns void
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  if not public.has_account(me) then raise exception 'need_account'; end if;
  if p_user = me or not public.is_member(p_room)
    or not exists (select 1 from public.room_members where room_id = p_room and user_id = p_user) then
    raise exception 'not_found';
  end if;
  if not public.has_account(p_user) then raise exception 'they_are_guest'; end if;
  if exists (select 1 from public.blocks where blocker_id = me and blocked_id = p_user) then
    raise exception 'you_blocked_them';
  end if;
  -- They aren't told, and neither is the person they blocked.
  if exists (select 1 from public.blocks where blocker_id = p_user and blocked_id = me) then return; end if;

  perform pg_advisory_xact_lock(hashtextextended('friends:' || least(me, p_user) || greatest(me, p_user), 0));
  update public.friendships set status = 'accepted' where requester_id = p_user and addressee_id = me;
  if found then return; end if;
  if (select count(*) from public.friendships
      where requester_id = me and status = 'pending' and created_at > now() - interval '1 day') >= 30 then
    raise exception 'slow_down';
  end if;
  insert into public.friendships (requester_id, addressee_id) values (me, p_user) on conflict do nothing;
end;
$$;

create function public.accept_friend(p_user uuid) returns void
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  update public.friendships set status = 'accepted' where requester_id = p_user and addressee_id = me;
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- Ends a friendship, turns down a request or takes one back.
create function public.remove_friend(p_user uuid) returns void
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  delete from public.friendships where (requester_id, addressee_id) in ((me, p_user), (p_user, me));
end;
$$;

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
  delete from public.entry_ips where seen_at < now() - interval '30 days';
  update public.bans set ip_hash = null, ip_expires_at = null where ip_expires_at < now();
end;
$$;

-- How many others are looking for someone, and how many are already in a match.
create function public.match_counts() returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  return (
    select jsonb_object_agg(mode, jsonb_build_object(
      'searching', (select count(*) from public.match_queue q
        where q.mode = modes.mode and q.user_id <> me and q.last_seen > now() - public.presence_window()),
      'chatting', (select count(*) from public.rooms r join public.room_members m on m.room_id = r.id
        where r.kind = 'match' and r.match_mode = modes.mode and r.ended_at is null
          and m.last_seen > now() - public.presence_window())))
    from unnest(enum_range(null::public.match_mode)) as modes(mode)
  );
end;
$$;
