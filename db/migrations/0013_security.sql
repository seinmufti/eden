-- Security: log-ins that can be cancelled, limits per network, blocks that work
-- both ways, and guest names that can't pass for someone's username.

-- Log-ins -------------------------------------------------------------------

-- One row per browser. Only a keyed hash of what is in its cookie is kept.
create table public.sessions (
  token_hash text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_used timestamptz not null default now()
);
create index sessions_user on public.sessions (user_id);

create function public.session_idle() returns interval
language sql immutable set search_path = '' as $$ select interval '90 days' $$;

-- Replaces the browser's earlier session, if it had one.
create function public.start_session(p_user uuid, p_hash text, p_old_hash text) returns void
language sql set search_path = '' as $$
  delete from public.sessions where token_hash = p_old_hash;
  insert into public.sessions (token_hash, user_id) values (p_hash, p_user);
$$;

create function public.end_session(p_hash text) returns void
language sql set search_path = '' as $$
  delete from public.sessions where token_hash = p_hash;
$$;

-- Who a cookie belongs to, or null.
create function public.session_user_id(p_hash text) returns uuid
language plpgsql set search_path = '' as $$
declare
  s public.sessions;
begin
  select * into s from public.sessions
  where token_hash = p_hash and last_used > now() - public.session_idle() and created_at > now() - interval '1 year';
  if s.last_used < now() - interval '1 day' then
    update public.sessions set last_used = now() where token_hash = p_hash;
  end if;
  return s.user_id;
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
  delete from public.login_attempts where tried_at < now() - interval '15 minutes';
  delete from public.sessions where last_used < now() - public.session_idle() or created_at < now() - interval '1 year';
  delete from public.entry_ips where seen_at < now() - interval '30 days';
  update public.bans set ip_hash = null, ip_expires_at = null where ip_expires_at < now();
end;
$$;

-- Names ---------------------------------------------------------------------

-- The same text for names that look the same: accents, spaces and punctuation go,
-- and letters from other alphabets become the Latin one they resemble.
create function public.looks_like(p_name text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(
    translate(lower(normalize(p_name, NFKD)),
      'аАαΑɑвВьЬβΒсСԁԀđĐеЕεΕɡһҺнНΗјЈкКκΚ1i|іІιΙıłŁӏӀмМΜпПηΝ0оОοΟøØрРρΡԛԚгГѕЅтТτΤυνѵԝԜωхХχΧуУγΥΖ',
      'aaaaabbbbbbccddddeeeeghhhhhjjkkkkllllllllllllmmmnnnnoooooooppppqqrrssttttuvvwwwxxxxyyyyz'),
    '[[:space:][:punct:]\u0300-\u036F\u2000-\u206F]', '', 'g');
$$;

alter table public.accounts add column look text generated always as (public.looks_like(username)) stored;
create index accounts_look on public.accounts (look);

-- Returns 'ok', 'banned', 'busy', 'slow_down' (too many new people from this
-- network), or 'taken' when the nickname is, or looks like, someone's username.
drop function public.enter_stroll(uuid, text, text);
create index entry_ips_hash on public.entry_ips (ip_hash);
create function public.enter_stroll(p_user uuid, p_nickname text, p_ip_hash text, p_account boolean default false)
returns text
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from public.bans b
    where (b.user_id = p_user and (b.expires_at is null or b.expires_at > now()))
       or (b.ip_hash = p_ip_hash and b.ip_expires_at > now())
  ) then
    return 'banned';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    if p_ip_hash is not null then
      -- One at a time per network, so parallel requests can't beat the limit.
      perform pg_advisory_xact_lock(hashtextextended('stroll:enter:' || p_ip_hash, 0));
      if (select count(*) from public.entry_ips e join public.profiles p on p.id = e.user_id
          where e.ip_hash = p_ip_hash and p.created_at > now() - interval '10 minutes') >= 10 then
        return 'slow_down';
      end if;
    end if;
    -- Far above what one network can reach, so it takes many to shut others out.
    if (select count(*) from public.profiles where created_at > now() - interval '1 minute') >= 120 then
      return 'busy';
    end if;
  end if;

  -- An account keeps its username.
  if exists (select 1 from public.accounts where user_id = p_user) then
    return 'ok';
  end if;
  -- An account's name was already checked, and may be close to another's.
  if not p_account and exists (
    select 1 from public.accounts
    where username = lower(p_nickname) or (look <> '' and look = public.looks_like(p_nickname))
  ) then
    return 'taken';
  end if;

  insert into public.profiles (id, nickname, age_confirmed_at)
  values (p_user, p_nickname, now())
  on conflict (id) do update set nickname = excluded.nickname;

  if p_ip_hash is not null then
    insert into public.entry_ips (user_id, ip_hash) values (p_user, p_ip_hash)
    on conflict (user_id) do update set ip_hash = excluded.ip_hash, seen_at = now();
  end if;

  return 'ok';
end;
$$;

-- The same as before, and signs out whoever else was using the account.
create or replace function public.finish_email(
  p_email text, p_hash text, p_current uuid, p_new uuid, p_username text, p_password_hash text, p_ip_hash text)
returns jsonb
language plpgsql set search_path = '' as $$
declare
  saved public.email_codes;
  known public.accounts;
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

  select * into known from public.accounts where email = p_email;
  if found then
    if p_password_hash is null then
      return jsonb_build_object('result', 'known', 'username', known.username);
    end if;
    who := known.user_id;
    update public.accounts set password_hash = p_password_hash where user_id = who;
  else
    select id into who from public.profiles p
    where p.id = p_current and not exists (select 1 from public.accounts where user_id = p.id);
    if who is not null
      and exists (select 1 from public.bans where user_id = who and (expires_at is null or expires_at > now())) then
      return jsonb_build_object('result', 'banned');
    end if;
    if p_username is null or p_password_hash is null then
      return jsonb_build_object('result', 'new', 'guest', who is not null);
    end if;
    -- One at a time, so two people can't claim the same name together.
    perform pg_advisory_xact_lock(hashtextextended('stroll:usernames', 0));
    if exists (select 1 from public.accounts where username = p_username) then
      return jsonb_build_object('result', 'taken');
    end if;
    if who is null then
      entered := public.enter_stroll(p_new, p_username, p_ip_hash, true);
      if entered <> 'ok' then return jsonb_build_object('result', entered); end if;
      who := p_new;
    end if;
    insert into public.accounts (user_id, email, username, password_hash)
    values (who, p_email, p_username, p_password_hash);
    update public.profiles set nickname = p_username where id = who;
  end if;
  delete from public.email_codes where email = p_email;
  -- A new password signs every other device out.
  delete from public.sessions where user_id = who;
  return jsonb_build_object('result', 'ok', 'user', who);
end;
$$;

-- Limits --------------------------------------------------------------------

create or replace function public.start_email_code(p_email text, p_hash text, p_ip_hash text) returns text
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('eden:email-codes', 0));
  if exists (select 1 from public.email_sends where email = p_email and sent_at > now() - interval '45 seconds')
    or (select count(*) from public.email_sends where email = p_email and sent_at > now() - interval '1 hour') >= 5
    or (select count(*) from public.email_sends where ip_hash = p_ip_hash and sent_at > now() - interval '1 hour') >= 5
    or (select count(*) from public.email_sends where ip_hash = p_ip_hash and sent_at > now() - interval '24 hours') >= 10 then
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

-- Counted per network, so strangers can't lock someone out of their account by
-- guessing. The limit over all networks together only stops large attacks.
create or replace function public.start_login(p_login text, p_login_hash text, p_ip_hash text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  found_account public.accounts;
begin
  perform pg_advisory_xact_lock(hashtextextended('stroll:login:' || p_login_hash, 0));
  if (select count(*) from public.login_attempts
      where login = p_login_hash and ip_hash is not distinct from p_ip_hash
        and tried_at > now() - interval '15 minutes') >= 10
    or (select count(*) from public.login_attempts
      where login = p_login_hash and tried_at > now() - interval '15 minutes') >= 100
    or (select count(*) from public.login_attempts
      where ip_hash = p_ip_hash and tried_at > now() - interval '15 minutes') >= 30 then
    return jsonb_build_object('result', 'slow_down');
  end if;
  insert into public.login_attempts (login, ip_hash) values (p_login_hash, p_ip_hash);
  select * into found_account from public.accounts where username = p_login or email = p_login;
  return jsonb_build_object('result', 'ok', 'user', found_account.user_id, 'password_hash', found_account.password_hash);
end;
$$;

drop function public.finish_login(text);
create function public.finish_login(p_login_hash text, p_ip_hash text default null) returns void
language sql set search_path = '' as $$
  delete from public.login_attempts where login = p_login_hash and ip_hash is not distinct from p_ip_hash;
$$;

-- Blocks --------------------------------------------------------------------

-- The same as before, without the messages and typing of people who blocked you.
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
    ));
end;
$$;
