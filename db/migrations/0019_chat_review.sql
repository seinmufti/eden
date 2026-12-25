-- Admins can search 1-on-1 chats, and get the finished ones by email once a day.
-- Only chats from now on, as people are told about it when they come in.

alter table public.upkeep
  add column review_from timestamptz not null default now(),
  add column last_report timestamptz not null default '-infinity';
alter table public.rooms add column reported_at timestamptz;

create function public.match_chats(p_rooms uuid[]) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'mode', r.match_mode,
    'began_at', r.created_at,
    'seconds', extract(epoch from r.ended_at - r.created_at)::int,
    'people', (
      select coalesce(jsonb_agg(p.nickname order by p.nickname, p.id), '[]')
      from public.room_members m join public.profiles p on p.id = m.user_id where m.room_id = r.id),
    'messages', (
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'author_name', m.author_name, 'body', m.body) order by m.id), '[]')
      from public.messages m where m.room_id = r.id)
  ) order by r.created_at desc, r.id), '[]')
  from public.rooms r where r.id = any (p_rooms);
$$;

-- By someone's name or by something that was said. The newest ones when nothing is searched for.
create function public.search_chats(p_text text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  wanted text := lower(btrim(coalesce(p_text, '')));
begin
  perform public.require_admin();
  return public.match_chats(array(
    select r.id from public.rooms r
    where r.kind = 'match' and r.created_at >= (select review_from from public.upkeep)
      and (wanted = ''
        or exists (
          select 1 from public.room_members m join public.profiles p on p.id = m.user_id
          where m.room_id = r.id and position(wanted in lower(p.nickname)) > 0)
        or exists (
          select 1 from public.messages m
          where m.room_id = r.id and (position(wanted in lower(m.body)) > 0 or position(wanted in lower(m.author_name)) > 0)))
    order by r.created_at desc limit 50));
end;
$$;

-- The finished chats that weren't in a report yet, or null when the last report was less than a day ago.
create function public.take_chat_report() returns jsonb
language plpgsql set search_path = '' as $$
declare
  taken uuid[];
begin
  update public.upkeep set last_report = now() where last_report < now() - interval '20 hours';
  if not found then return null; end if;
  with marked as (
    update public.rooms set reported_at = now()
    where kind = 'match' and ended_at is not null and reported_at is null
      and created_at >= (select review_from from public.upkeep)
    returning id)
  select coalesce(array_agg(id), '{}') into taken from marked;
  return public.match_chats(taken);
end;
$$;

-- For when the email didn't go out, so the next one has them.
create function public.return_chat_report(p_rooms uuid[]) returns void
language sql set search_path = '' as $$
  update public.rooms set reported_at = null where id = any (p_rooms);
  update public.upkeep set last_report = '-infinity';
$$;

-- The same as before, but 1-on-1 chats stay for two days rather than one, so a late report still has them.
create or replace function public.clean_up() returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.match_queue where last_seen < now() - public.presence_window();
  update public.rooms r set ended_at = now()
  where r.kind = 'match' and r.ended_at is null and exists (
    select 1 from public.room_members m
    where m.room_id = r.id and m.last_seen < now() - public.presence_window());
  delete from public.rooms where kind = 'match' and ended_at < now() - interval '50 hours';
  delete from public.messages m using public.rooms r
  where r.id = m.room_id and (
    (r.kind = 'match' and m.created_at < now() - interval '50 hours')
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
