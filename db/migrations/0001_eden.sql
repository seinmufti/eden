-- Eden's database: plain Postgres, no extensions.
--
-- Browsers never reach this directly. Eden's server says who is asking (see
-- src/lib/db.ts) and calls the functions below, which do all the checking.
-- They raise short codes ('not_active', 'slow_down', ...) that the app turns
-- into messages; see src/lib/errors.ts.

create type public.room_kind as enum ('public', 'match', 'dm');
create type public.match_mode as enum ('voice', 'text');
create type public.report_status as enum ('open', 'dismissed', 'actioned');
create type public.friendship_status as enum ('pending', 'accepted');

create table public.profiles (
  id uuid primary key,
  nickname text not null
    check (nickname = btrim(nickname) and char_length(nickname) between 2 and 24),
  age_confirmed_at timestamptz not null,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create index profiles_created on public.profiles (created_at);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  kind public.room_kind not null,
  name text check (char_length(name) between 2 and 40),
  topic text check (char_length(topic) <= 140),
  match_mode public.match_mode,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  check ((kind = 'public') = (name is not null)),
  check ((kind = 'match') = (match_mode is not null))
);
create unique index rooms_public_name on public.rooms (lower(name)) where kind = 'public';

create table public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index room_members_user on public.room_members (user_id);

create table public.messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  -- Copied at send time so history stays readable after the author leaves.
  author_name text not null,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index messages_room on public.messages (room_id, id desc);
create index messages_user_recent on public.messages (user_id, created_at desc);

create table public.match_queue (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  mode public.match_mode not null,
  interests text[] not null default '{}' check (cardinality(interests) <= 5),
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index match_queue_waiting on public.match_queue (mode, joined_at);

create table public.friendships (
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status public.friendship_status not null default 'pending',
  created_at timestamptz not null default now(),
  primary key (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);
create unique index friendships_pair on public.friendships
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked on public.blocks (blocked_id);

create table public.reports (
  id bigint generated always as identity primary key,
  reporter_id uuid references public.profiles (id) on delete set null,
  reported_id uuid references public.profiles (id) on delete set null,
  room_id uuid references public.rooms (id) on delete set null,
  -- Copied so a report still makes sense after the originals are gone.
  reporter_name text not null,
  reported_name text not null,
  room_label text not null,
  reason text not null check (char_length(reason) between 1 and 1000),
  evidence jsonb not null default '[]',
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null
);
create index reports_open on public.reports (created_at) where status = 'open';

create table public.bans (
  id bigint generated always as identity primary key,
  -- Not tied to profiles, so deleting an account does not lift its ban.
  user_id uuid not null,
  reason text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz, -- null means permanent
  ip_hash text,
  ip_expires_at timestamptz,
  check ((ip_hash is null) = (ip_expires_at is null))
);
create index bans_user on public.bans (user_id);
create index bans_ip on public.bans (ip_hash) where ip_hash is not null;

-- Last hashed address per person, kept only so a ban can cover it.
create table public.entry_ips (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  ip_hash text not null,
  seen_at timestamptz not null default now()
);

-- Helpers -------------------------------------------------------------------

-- The person this request is for.
create function public.me() returns uuid
language sql stable set search_path = '' as $$
  select nullif(current_setting('eden.me', true), '')::uuid
$$;

-- True when the caller has passed the age gate and is not banned.
create function public.is_active() returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = public.me())
    and not exists (
      select 1 from public.bans b
      where b.user_id = public.me() and (b.expires_at is null or b.expires_at > now())
    );
$$;

create function public.is_member(p_room uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.room_members m
    where m.room_id = p_room and m.user_id = public.me()
  );
$$;

-- What the app needs to know about the caller. Works for banned people too,
-- so they can be told why they are out. Returns null before entry.
create function public.my_status() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'nickname', p.nickname,
    'is_admin', p.is_admin,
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

-- Creates or renames a profile. The API route checks the age box first.
-- Returns 'ok', 'banned', or 'busy' when a flood of new guests is arriving.
create function public.enter_eden(p_user uuid, p_nickname text, p_ip_hash text)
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

-- Starting rooms ------------------------------------------------------------

insert into public.rooms (kind, name, topic) values
  ('public', 'The Porch', 'Say hello. No topic needed.'),
  ('public', 'Night Owls', 'For anyone who should be asleep.'),
  ('public', 'Now Playing', 'Songs, albums, gigs and guilty pleasures.'),
  ('public', 'Game Table', 'What are you playing? Find someone to play with.'),
  ('public', 'Language Swap', 'Practise a language with someone who speaks it.'),
  ('public', 'Big Questions', 'Slow conversations about large things.');

-- Being here ----------------------------------------------------------------

-- How long someone counts as present without a ping. Browsers slow a hidden
-- tab's timers to about once a minute, so this has to allow for that.
create function public.presence_window() returns interval
language sql immutable set search_path = '' as $$ select interval '150 seconds' $$;

create function public.require_active() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if not public.is_active() then raise exception 'not_active'; end if;
  return public.me();
end;
$$;

-- Room functions ------------------------------------------------------------

create function public.list_rooms()
returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  perform public.require_active();
  return (
    select jsonb_agg(to_jsonb(x) order by x.people desc, x.name) from (
      select r.id, r.name, r.topic,
        (select count(*) from public.room_members m
         where m.room_id = r.id and m.last_seen > now() - public.presence_window()) as people
      from public.rooms r where r.kind = 'public' and r.ended_at is null
    ) x
  );
end;
$$;

create function public.join_room(p_room uuid) returns void
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  if not exists (select 1 from public.rooms where id = p_room and kind = 'public')
    and not public.is_member(p_room) then
    raise exception 'not_found';
  end if;
  insert into public.room_members (room_id, user_id) values (p_room, me)
  on conflict (room_id, user_id) do update set last_seen = now();
end;
$$;

-- The app calls this every couple of seconds. It says "still here", and returns
-- who else is and what was said after message p_after (or the last 100 messages
-- when p_after is null). Also clears out people whose tab
-- vanished without saying goodbye, and ends a match whose other half is gone.
create function public.room_sync(p_room uuid, p_after bigint) returns jsonb
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
  r public.rooms;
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

  return jsonb_build_object(
    'ended', r.ended_at is not null,
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname)
                                order by m.joined_at, p.id), '[]')
      from public.room_members m join public.profiles p on p.id = m.user_id
      where m.room_id = p_room
    ),
    'messages', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]') from (
        (select id, user_id, author_name, body, created_at from public.messages
         where p_after is null and room_id = p_room order by id desc limit 100)
        union all
        (select id, user_id, author_name, body, created_at from public.messages
         where room_id = p_room and id > p_after order by id limit 200)
      ) x
    ));
end;
$$;

-- Leaving a match ends it for both people. Their membership stays so either
-- can still report what was said.
create function public.leave_room(p_room uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update public.rooms set ended_at = now()
  where id = p_room and kind = 'match' and ended_at is null and public.is_member(p_room);
  delete from public.room_members m using public.rooms r
  where m.room_id = p_room and m.user_id = public.me() and r.id = m.room_id and r.kind = 'public';
end;
$$;

create function public.send_message(p_room uuid, p_body text) returns jsonb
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
  insert into public.messages (room_id, user_id, author_name, body, created_at)
  select p_room, me, p.nickname, text_body, clock_timestamp()
  from public.profiles p where p.id = me
  returning * into saved;
  return to_jsonb(saved) - 'room_id';
end;
$$;

-- Whether the caller may join a room's voice, and under what name.
create function public.voice_access(p_room uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  return (
    select jsonb_build_object('user_id', me, 'nickname', p.nickname, 'kind', r.kind)
    from public.rooms r
    join public.room_members m on m.room_id = r.id and m.user_id = me
    join public.profiles p on p.id = me
    where r.id = p_room and r.ended_at is null and (r.kind <> 'match' or r.match_mode = 'voice')
  );
end;
$$;

-- Matching ------------------------------------------------------------------

-- Joins the queue or, if someone suitable is waiting, pairs with them. Call it
-- every few seconds while waiting: each call also says "still here".
-- Returns the room, or null to keep waiting.
create function public.find_match(p_mode public.match_mode, p_interests text[] default '{}')
returns uuid
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
  wanted text[];
  partner uuid;
  room uuid;
begin
  select coalesce(array_agg(tag), '{}') into wanted from (
    select distinct left(lower(btrim(t)), 24) as tag
    from unnest(p_interests) t where btrim(t) <> '' limit 5
  ) tags;

  -- One pairing at a time. A single lock covers both modes because a person
  -- switching modes in a second tab could otherwise be paired twice.
  perform pg_advisory_xact_lock(hashtextextended('eden:matching', 0));

  -- Someone may have picked us since the last call.
  select r.id into room from public.rooms r
  join public.room_members m on m.room_id = r.id and m.user_id = me
  where r.kind = 'match' and r.ended_at is null
  order by r.created_at desc limit 1;
  if room is not null then
    if (select match_mode from public.rooms where id = room) = p_mode then return room; end if;
    update public.rooms set ended_at = now() where id = room;
    room := null;
  end if;

  delete from public.match_queue where last_seen < now() - public.presence_window();

  select q.user_id into partner
  from public.match_queue q
  where q.mode = p_mode and q.user_id <> me
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = me and b.blocked_id = q.user_id)
         or (b.blocker_id = q.user_id and b.blocked_id = me))
    and not exists (
      select 1 from public.bans b
      where b.user_id = q.user_id and (b.expires_at is null or b.expires_at > now()))
    -- Don't hand back someone either of you just left.
    and not exists (
      select 1 from public.rooms r
      join public.room_members a on a.room_id = r.id and a.user_id = me
      join public.room_members b on b.room_id = r.id and b.user_id = q.user_id
      where r.kind = 'match' and r.ended_at > now() - interval '2 minutes')
  order by q.interests && wanted desc, q.joined_at
  limit 1;

  if partner is null then
    insert into public.match_queue (user_id, mode, interests) values (me, p_mode, wanted)
    on conflict (user_id) do update set
      joined_at = case when match_queue.mode = excluded.mode then match_queue.joined_at else now() end,
      mode = excluded.mode, interests = excluded.interests, last_seen = now();
    return null;
  end if;

  delete from public.match_queue where user_id in (me, partner);
  insert into public.rooms (kind, match_mode) values ('match', p_mode) returning id into room;
  insert into public.room_members (room_id, user_id) values (room, me), (room, partner);
  return room;
end;
$$;

-- Leaves the queue, and ends a match that landed at the same moment.
create function public.stop_matching() returns void
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('eden:matching', 0));
  delete from public.match_queue where user_id = public.me();
  update public.rooms r set ended_at = now()
  where r.kind = 'match' and r.ended_at is null
    and exists (select 1 from public.room_members where room_id = r.id and user_id = public.me());
end;
$$;

-- Blocks --------------------------------------------------------------------

create function public.block_person(p_user uuid) returns void
language plpgsql set search_path = '' as $$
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
language sql set search_path = '' as $$
  delete from public.blocks where blocker_id = public.me() and blocked_id = p_user;
$$;

create function public.my_blocks() returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname)
                              order by b.created_at desc), '[]')
    from public.blocks b join public.profiles p on p.id = b.blocked_id
    where b.blocker_id = me
  );
end;
$$;

-- Reports -------------------------------------------------------------------

-- Keeps a copy of the room's recent messages, because the originals expire.
create function public.report_person(p_user uuid, p_room uuid, p_reason text) returns void
language plpgsql set search_path = '' as $$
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
language plpgsql stable set search_path = '' as $$
begin
  if not public.is_active()
    or not exists (select 1 from public.profiles where id = public.me() and is_admin) then
    raise exception 'not_admin';
  end if;
  return public.me();
end;
$$;

create function public.open_reports() returns jsonb
language plpgsql stable set search_path = '' as $$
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
language plpgsql set search_path = '' as $$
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
language plpgsql set search_path = '' as $$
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
  return target;
end;
$$;

-- Cleanup -------------------------------------------------------------------

-- Match chats last a day and room chats 30 days. Reports keep their own copy.
create function public.clean_up() returns void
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
  delete from public.entry_ips where seen_at < now() - interval '30 days';
  update public.bans set ip_hash = null, ip_expires_at = null where ip_expires_at < now();
end;
$$;

create table public.upkeep (
  only_row boolean primary key default true check (only_row),
  last_run timestamptz not null default now()
);
insert into public.upkeep default values;

-- Safe to call as often as you like: it only does the work every ten minutes.
create function public.clean_up_if_due() returns void
language plpgsql set search_path = '' as $$
begin
  update public.upkeep set last_run = now() where last_run < now() - interval '10 minutes';
  if found then perform public.clean_up(); end if;
end;
$$;
