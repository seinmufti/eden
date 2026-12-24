-- Blocking, reporting, banning and message cleanup.

alter table public.reports
  add column reporter_name text not null default '',
  add column reported_name text not null default '',
  add column room_label text not null default '';

-- Blocks --------------------------------------------------------------------

create function public.block_person(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  if p_user = me or not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'not_found';
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (me, p_user) on conflict do nothing;
  delete from public.friendships
  where (requester_id, addressee_id) in ((me, p_user), (p_user, me));
  update public.rooms r set ended_at = now()
  where r.kind = 'match' and r.ended_at is null
    and exists (select 1 from public.room_members where room_id = r.id and user_id = me)
    and exists (select 1 from public.room_members where room_id = r.id and user_id = p_user);
end;
$$;

create function public.unblock_person(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.blocks where blocker_id = auth.uid() and blocked_id = p_user;
$$;

create function public.my_blocks() returns table (id uuid, nickname text)
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  return query select p.id, p.nickname from public.blocks b
    join public.profiles p on p.id = b.blocked_id
    where b.blocker_id = me order by b.created_at desc;
end;
$$;

-- Reports -------------------------------------------------------------------

-- Keeps a copy of the room's recent messages, because the originals expire.
create function public.report_person(p_user uuid, p_room uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.require_active();
  why text := btrim(p_reason, E' \t\r\n');
begin
  if why is null or char_length(why) not between 1 and 1000 then raise exception 'bad_reason'; end if;
  if p_user = me or not public.is_member(p_room)
    or not (
      exists (select 1 from public.room_members where room_id = p_room and user_id = p_user)
      or exists (select 1 from public.messages where room_id = p_room and user_id = p_user)
    ) then
    raise exception 'not_found';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('report:' || me, 0));
  if (select count(*) from public.reports
      where reporter_id = me and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'slow_down';
  end if;

  insert into public.reports
    (reporter_id, reporter_name, reported_id, reported_name, room_id, room_label, reason, evidence)
  select me, (select nickname from public.profiles where id = me),
    p_user, (select nickname from public.profiles where id = p_user),
    p_room, coalesce(r.name, 'Private ' || r.match_mode || ' match', 'Direct messages'), why,
    (select coalesce(jsonb_agg(to_jsonb(m) order by m.id), '[]') from (
      select id, user_id, author_name, body, created_at from public.messages
      where room_id = p_room order by id desc limit 50) m)
  from public.rooms r where r.id = p_room;
end;
$$;

-- Moderation ----------------------------------------------------------------

create function public.require_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_active()
    or not exists (select 1 from public.profiles where id = auth.uid() and is_admin) then
    raise exception 'not_admin';
  end if;
  return auth.uid();
end;
$$;

create function public.open_reports() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') from (
      select r.id, r.reporter_name, r.reported_id, r.reported_name, r.room_label, r.reason,
        r.evidence, r.created_at,
        (select count(distinct o.reporter_id) from public.reports o
         where o.reported_id = r.reported_id) as reporters,
        (select count(*) from public.bans b where b.user_id = r.reported_id) as past_bans
      from public.reports r where r.status = 'open' order by r.created_at limit 50
    ) x
  );
end;
$$;

create function public.dismiss_report(p_report bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.require_admin();
begin
  update public.reports set status = 'dismissed', resolved_at = now(), resolved_by = me
  where id = p_report and status = 'open';
  if not found then raise exception 'already_resolved'; end if;
end;
$$;

-- Bans the reported person and removes them everywhere. p_days null means
-- permanent. The reason is shown to them. Returns their id so the server can
-- also cut their voice connection.
create function public.ban_from_report(p_report bigint, p_days int, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.require_admin();
  target uuid;
  why text := btrim(p_reason, E' \t\r\n');
begin
  if why is null or char_length(why) not between 1 and 300 or p_days < 1 or p_days > 3650 then
    raise exception 'bad_reason';
  end if;
  select reported_id into target from public.reports
  where id = p_report and status = 'open' for update;
  if not found then raise exception 'already_resolved'; end if;
  if target is null or exists (select 1 from public.profiles where id = target and is_admin) then
    raise exception 'not_found';
  end if;

  insert into public.bans (user_id, reason, created_by, expires_at, ip_hash, ip_expires_at)
  select target, why, me, now() + make_interval(days => p_days), ip.hash,
    -- Addresses get passed on to other people, so never hold one for long.
    case when ip.hash is not null
      then now() + make_interval(days => least(coalesce(p_days, 30), 30)) end
  from (select (select ip_hash from public.entry_ips where user_id = target) as hash) ip;

  delete from public.match_queue where user_id = target;
  update public.rooms r set ended_at = now()
  where r.kind = 'match' and r.ended_at is null
    and exists (select 1 from public.room_members where room_id = r.id and user_id = target);
  delete from public.room_members m using public.rooms r
  where m.user_id = target and r.id = m.room_id and r.kind = 'public';

  update public.reports set status = 'actioned', resolved_at = now(), resolved_by = me
  where reported_id = target and status = 'open';
  perform realtime.send('{}'::jsonb, 'banned', 'user:' || target, true);
  return target;
end;
$$;

-- Cleanup -------------------------------------------------------------------

-- Match chats last a day and room chats 30 days. Reports keep their own copy.
create function public.clean_up() returns void
language plpgsql security definer set search_path = '' as $$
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
  delete from public.entry_ips where seen_at < now() - interval '30 days';
  update public.bans set ip_hash = null, ip_expires_at = null where ip_expires_at < now();
end;
$$;
grant execute on function public.clean_up() to service_role;

-- Supabase has pg_cron. The local test database doesn't, so tests call
-- clean_up() themselves.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('eden-clean-up', '*/10 * * * *', 'select public.clean_up()');
  end if;
end;
$$;

grant execute on function public.block_person(uuid), public.unblock_person(uuid),
  public.my_blocks(), public.report_person(uuid, uuid, text), public.open_reports(),
  public.dismiss_report(bigint), public.ban_from_report(bigint, int, text) to authenticated;
