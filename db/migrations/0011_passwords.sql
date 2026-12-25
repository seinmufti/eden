-- Accounts have a password, chosen after the email code. The app hashes it; only
-- the hash is ever stored or compared here.

alter table public.accounts add column password_hash text;

create table public.login_attempts (
  id bigint generated always as identity primary key,
  login text not null, -- A keyed hash of what was typed, which may be anything.
  ip_hash text,
  tried_at timestamptz not null default now()
);
create index login_attempts_recent on public.login_attempts (login, tried_at);

-- Counts an attempt, then returns the account to check the password against:
-- {result: ok | slow_down, user, password_hash}. An unknown login looks the same,
-- only without a user.
create function public.start_login(p_login text, p_login_hash text, p_ip_hash text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  found_account public.accounts;
begin
  perform pg_advisory_xact_lock(hashtextextended('stroll:login:' || p_login_hash, 0));
  if (select count(*) from public.login_attempts
      where login = p_login_hash and tried_at > now() - interval '15 minutes') >= 10
    or (select count(*) from public.login_attempts
      where ip_hash = p_ip_hash and tried_at > now() - interval '15 minutes') >= 30 then
    return jsonb_build_object('result', 'slow_down');
  end if;
  insert into public.login_attempts (login, ip_hash) values (p_login_hash, p_ip_hash);
  select * into found_account from public.accounts where username = p_login or email = p_login;
  return jsonb_build_object('result', 'ok', 'user', found_account.user_id, 'password_hash', found_account.password_hash);
end;
$$;

-- Someone who got in starts counting from nothing again.
create function public.finish_login(p_login_hash text) returns void
language sql set search_path = '' as $$
  delete from public.login_attempts where login = p_login_hash;
$$;

-- Checks a code. Without a password it only says who it is for, and the code stays
-- usable: 'new' (with whether this browser's guest will become the account) or
-- 'known' (with the username). With one, it makes the account, or gives an
-- existing one a new password, and the code is used up.
-- Returns {result: ok | wrong | new | known | taken | banned | busy, user, guest, username}.
drop function public.finish_email(text, text, uuid, uuid, text, text);
create function public.finish_email(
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
      entered := public.enter_stroll(p_new, p_username, p_ip_hash);
      if entered <> 'ok' then return jsonb_build_object('result', entered); end if;
      who := p_new;
    end if;
    insert into public.accounts (user_id, email, username, password_hash)
    values (who, p_email, p_username, p_password_hash);
    update public.profiles set nickname = p_username where id = who;
  end if;
  delete from public.email_codes where email = p_email;
  return jsonb_build_object('result', 'ok', 'user', who);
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
  delete from public.entry_ips where seen_at < now() - interval '30 days';
  update public.bans set ip_hash = null, ip_expires_at = null where ip_expires_at < now();
end;
$$;
