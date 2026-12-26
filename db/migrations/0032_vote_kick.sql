-- Voting someone out of a public room. More than half of the others have to agree,
-- and at least two people. They can't come back for ten minutes.

create table public.kick_votes (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms (id) on delete cascade,
  target_id uuid not null references public.profiles (id) on delete cascade,
  started_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  ends_at timestamptz not null default now() + interval '30 seconds', -- Earlier once it's decided.
  kicked boolean not null default false
);
create index kick_votes_room on public.kick_votes (room_id, id desc);
create index kick_votes_target on public.kick_votes (target_id);
create index kick_votes_starter on public.kick_votes (started_by);

create table public.kick_ballots (
  vote_id bigint not null references public.kick_votes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kick boolean not null,
  primary key (vote_id, user_id)
);
create index kick_ballots_user on public.kick_ballots (user_id);

create function public.is_kicked(p_room uuid, p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.kick_votes
    where target_id = p_user and room_id = p_room and kicked and ends_at > now() - interval '10 minutes');
$$;

-- Who may vote: everyone who was here when it started and still is, except the person it's about.
create function public.kick_voters(p_vote public.kick_votes) returns setof uuid
language sql stable set search_path = '' as $$
  select m.user_id from public.room_members m
  where m.room_id = p_vote.room_id and m.user_id <> p_vote.target_id
    and m.joined_at <= p_vote.created_at and m.last_seen > now() - public.presence_window();
$$;

-- The room's vote as the caller sees it, for a few seconds after it ends too.
-- Null when there is none, and for the person it's about.
create function public.kick_vote(p_room uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', v.id,
    'nickname', (select nickname from public.profiles where id = v.target_id),
    'seconds', greatest(0, ceil(extract(epoch from v.ends_at - now())))::int,
    'yes', c.yes,
    'needed', greatest(2, c.voters / 2 + 1),
    'may_vote', c.may_vote,
    'mine', (select b.kick from public.kick_ballots b where b.vote_id = v.id and b.user_id = public.me()),
    'result', case when v.kicked then 'kicked' when v.ends_at <= now() then 'stays' end)
  from (select * from public.kick_votes where room_id = p_room order by id desc limit 1) latest
  join public.kick_votes v on v.id = latest.id
  cross join lateral (
    select count(*)::int as voters, (count(*) filter (where b.kick))::int as yes, coalesce(bool_or(k = public.me()), false) as may_vote
    from public.kick_voters(v) k left join public.kick_ballots b on b.vote_id = v.id and b.user_id = k
  ) c
  where v.ends_at > now() - interval '5 seconds' and v.target_id <> public.me();
$$;

create function public.start_kick(p_room uuid, p_user uuid) returns void
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
  vote public.kick_votes;
begin
  if not public.is_member(p_room) then raise exception 'not_member'; end if;
  -- The same lock as for joining, so nobody slips back in while being voted out.
  perform pg_advisory_xact_lock(hashtextextended('join:' || p_room, 0));
  if p_user is null or p_user = me or not exists (
    select 1 from public.room_members m join public.rooms r on r.id = m.room_id
    where r.id = p_room and r.kind = 'public' and m.user_id = p_user
      and m.last_seen > now() - public.presence_window()) then
    raise exception 'not_found';
  end if;
  if (select count(*) from public.room_members
      where room_id = p_room and user_id <> p_user and last_seen > now() - public.presence_window()) < 2 then
    raise exception 'few_people';
  end if;
  -- One at a time, and no asking over and over.
  if exists (
    select 1 from public.kick_votes
    where room_id = p_room and (ends_at > now()
      or (created_at > now() - interval '2 minutes' and (started_by = me or target_id = p_user)))) then
    raise exception 'vote_wait';
  end if;
  delete from public.kick_votes where room_id = p_room and created_at < now() - interval '1 day';
  insert into public.kick_votes (room_id, target_id, started_by) values (p_room, p_user, me) returning * into vote;
  insert into public.kick_ballots (vote_id, user_id, kick) values (vote.id, me, true);
end;
$$;

-- Returns who was voted out, if this vote decided it.
create function public.vote_kick(p_room uuid, p_vote bigint, p_kick boolean) returns uuid
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
  vote public.kick_votes;
  voters int;
  yes int;
  no int;
begin
  if not public.is_member(p_room) then raise exception 'not_member'; end if;
  perform pg_advisory_xact_lock(hashtextextended('join:' || p_room, 0));
  select * into vote from public.kick_votes where id = p_vote and room_id = p_room and ends_at > now();
  if not found or p_kick is null or me not in (select public.kick_voters(vote)) then raise exception 'not_found'; end if;
  insert into public.kick_ballots (vote_id, user_id, kick) values (vote.id, me, p_kick) on conflict do nothing;

  select count(*), count(*) filter (where b.kick), count(*) filter (where not b.kick) into voters, yes, no
  from public.kick_voters(vote) k left join public.kick_ballots b on b.vote_id = vote.id and b.user_id = k;
  if yes >= greatest(2, voters / 2 + 1) then
    update public.kick_votes set ends_at = now(), kicked = true where id = vote.id;
    delete from public.room_members where room_id = p_room and user_id = vote.target_id;
    return vote.target_id;
  end if;
  if voters - no < greatest(2, voters / 2 + 1) then
    update public.kick_votes set ends_at = now() where id = vote.id;
  end if;
  return null;
end;
$$;

-- The same as before, but not for someone who was voted out.
create or replace function public.join_room(p_room uuid) returns void
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  if not exists (select 1 from public.rooms where id = p_room and kind = 'public' and ended_at is null)
    and not public.is_member(p_room) then
    raise exception 'not_found';
  end if;
  -- One at a time, so two people can't both take the last place.
  perform pg_advisory_xact_lock(hashtextextended('join:' || p_room, 0));
  if public.is_kicked(p_room, me) then raise exception 'kicked'; end if;
  if (select count(*) from public.room_members m
      where m.room_id = p_room and m.user_id <> me
        and m.last_seen > now() - public.presence_window()) >= public.room_limit() then
    raise exception 'full';
  end if;
  insert into public.room_members (room_id, user_id) values (p_room, me)
  on conflict (room_id, user_id) do update set last_seen = now();
end;
$$;

-- The same as before, with the vote that is going on.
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
    'vote', case when r.kind = 'public' then public.kick_vote(p_room) end,
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nickname', p.nickname,
                                                   'typing', coalesce(m.typing_until > now(), false) and p.id <> all (blocked_me),
                                                   'friendship', (
                                                     select case when f.status = 'accepted' then 'friends' when f.requester_id = me then 'sent' else 'asked' end
                                                     from public.friendships f
                                                     where (f.requester_id, f.addressee_id) in ((me, p.id), (p.id, me))))
                                order by m.joined_at, p.id), '[]')
      from public.room_members m join public.profiles p on p.id = m.user_id
      where m.room_id = p_room
    ),
    'messages', (
      select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]') from (
        (select id, user_id, author_name, body, created_at, mentions from public.messages
         where p_after is null and room_id = p_room
           and (user_id is null or user_id <> all (blocked_me)) order by id desc limit 100)
        union all
        (select id, user_id, author_name, body, created_at, mentions from public.messages
         where room_id = p_room and id > p_after
           and (user_id is null or user_id <> all (blocked_me)) order by id limit 200)
      ) x
    ),
    -- All of them every time, as an older message can be liked at any moment.
    'likes', (
      select coalesce(jsonb_agg(jsonb_build_object('id', y.message_id, 'count', y.count, 'mine', y.mine)), '[]') from (
        select l.message_id, count(*) as count, bool_or(l.user_id = me) as mine
        from public.message_likes l
        where l.message_id in (select id from public.messages where room_id = p_room order by id desc limit 300)
          and l.user_id <> all (blocked_me)
          and not exists (select 1 from public.blocks where blocker_id = me and blocked_id = l.user_id)
        group by l.message_id
      ) y
    ));
end;
$$;
