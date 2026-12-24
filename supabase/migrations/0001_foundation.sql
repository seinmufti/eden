-- Eden foundation: tables, access policies and guest entry.
--
-- Rule for the whole schema: browsers may only read, and only through the
-- policies below. Every write goes through a function that does its own checks.

create type public.room_kind as enum ('public', 'match', 'dm');
create type public.match_mode as enum ('voice', 'text');
create type public.report_status as enum ('open', 'dismissed', 'actioned');
create type public.friendship_status as enum ('pending', 'accepted');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null
    check (nickname = btrim(nickname) and char_length(nickname) between 2 and 24),
  age_confirmed_at timestamptz not null,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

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

-- True when the caller has passed the age gate and is not banned.
create function public.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid())
    and not exists (
      select 1 from public.bans b
      where b.user_id = auth.uid() and (b.expires_at is null or b.expires_at > now())
    );
$$;

create function public.is_member(p_room uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.room_members m
    where m.room_id = p_room and m.user_id = auth.uid()
  );
$$;

-- People you can see: yourself, anyone sharing a room, and friend requests.
create function public.can_see_person(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user = auth.uid()
    or exists (
      select 1 from public.room_members mine
      join public.room_members theirs using (room_id)
      where mine.user_id = auth.uid() and theirs.user_id = p_user
    )
    or exists (
      select 1 from public.friendships f
      where (f.requester_id = auth.uid() and f.addressee_id = p_user)
         or (f.addressee_id = auth.uid() and f.requester_id = p_user)
    );
$$;

-- What the app needs to know about the caller. Works for banned people too,
-- so they can be told why they are out. Returns null before entry.
create function public.my_status() returns jsonb
language sql stable security definer set search_path = '' as $$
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
  from public.profiles p where p.id = auth.uid();
$$;

-- Creates the caller's profile. Server only: the API route confirms who the
-- user is and that they ticked the age box before calling this.
-- Returns 'ok' or 'banned'.
create function public.enter_eden(p_user uuid, p_nickname text, p_ip_hash text)
returns text
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.bans b
    where (b.user_id = p_user and (b.expires_at is null or b.expires_at > now()))
       or (b.ip_hash = p_ip_hash and b.ip_expires_at > now())
  ) then
    return 'banned';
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

-- Access --------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.messages enable row level security;
alter table public.match_queue enable row level security;
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
alter table public.bans enable row level security;
alter table public.entry_ips enable row level security;

-- Supabase grants broad rights on new objects by default. Start from nothing.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Only these profile columns are ever visible to other people.
grant select (id, nickname, created_at) on public.profiles to authenticated;
grant select on public.rooms, public.room_members, public.messages,
  public.friendships, public.blocks to authenticated;
grant execute on function public.is_active(), public.is_member(uuid),
  public.can_see_person(uuid), public.my_status() to authenticated;

create policy "see people around you" on public.profiles for select to authenticated
  using ((select public.is_active()) and public.can_see_person(id));

create policy "see public rooms and your own" on public.rooms for select to authenticated
  using ((select public.is_active()) and (kind = 'public' or public.is_member(id)));

create policy "see who is in your rooms" on public.room_members for select to authenticated
  using ((select public.is_active()) and public.is_member(room_id));

create policy "read rooms you are in" on public.messages for select to authenticated
  using ((select public.is_active()) and public.is_member(room_id));

create policy "see your friendships" on public.friendships for select to authenticated
  using ((select public.is_active()) and (select auth.uid()) in (requester_id, addressee_id));

create policy "see your blocks" on public.blocks for select to authenticated
  using ((select public.is_active()) and blocker_id = (select auth.uid()));

-- Starting rooms ------------------------------------------------------------

insert into public.rooms (kind, name, topic) values
  ('public', 'The Porch', 'Say hello. No topic needed.'),
  ('public', 'Night Owls', 'For anyone who should be asleep.'),
  ('public', 'Now Playing', 'Songs, albums, gigs and guilty pleasures.'),
  ('public', 'Game Table', 'What are you playing? Find someone to play with.'),
  ('public', 'Language Swap', 'Practise a language with someone who speaks it.'),
  ('public', 'Big Questions', 'Slow conversations about large things.');
