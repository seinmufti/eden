-- Guests have a nickname, which anyone may share. Accounts have a username of
-- their own. profiles.nickname stays the name everyone sees, for both.

alter table public.accounts add column username text;

-- Accounts from before keep their nickname if it works as a username.
with named as (
  select a.user_id, regexp_replace(lower(p.nickname), '[^a-z0-9_]+', '_', 'g') as name, a.created_at
  from public.accounts a join public.profiles p on p.id = a.user_id
), numbered as (
  select *, row_number() over (partition by name order by created_at, user_id) as n from named
)
update public.accounts a
set username = case when n.name ~ '^[a-z0-9_]{3,20}$' and n.n = 1 then n.name
  else 'user_' || left(replace(a.user_id::text, '-', ''), 12) end
from numbered n where n.user_id = a.user_id;
update public.profiles p set nickname = a.username from public.accounts a where a.user_id = p.id;

alter table public.accounts
  alter column username set not null,
  add constraint accounts_username_key unique (username),
  add constraint accounts_username_check check (username ~ '^[a-z0-9_]{3,20}$');

-- Returns 'ok', 'banned', 'busy', or 'taken' when the nickname is someone's username.
create or replace function public.enter_stroll(p_user uuid, p_nickname text, p_ip_hash text)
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
  if not exists (select 1 from public.profiles where id = p_user)
    and (select count(*) from public.profiles where created_at > now() - interval '1 minute') >= 30 then
    return 'busy';
  end if;

  -- An account keeps its username.
  if exists (select 1 from public.accounts where user_id = p_user) then
    return 'ok';
  end if;
  if exists (select 1 from public.accounts where username = lower(p_nickname)) then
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

-- Whoever is new, or a guest until now, is asked for a username: 'new' leaves
-- the code usable, and so does 'taken'.
drop function public.finish_email(text, text, uuid, uuid, text, text);
create function public.finish_email(p_email text, p_hash text, p_current uuid, p_new uuid, p_username text, p_ip_hash text)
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
    end if;
    if p_username is null then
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
    insert into public.accounts (user_id, email, username) values (who, p_email, p_username);
    update public.profiles set nickname = p_username where id = who;
  end if;
  delete from public.email_codes where email = p_email;
  return jsonb_build_object('result', 'ok', 'user', who);
end;
$$;
