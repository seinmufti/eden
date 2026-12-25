-- How many people reach the front page, and how far they get. Shows whether ads work.

create table public.visits (
  id uuid primary key,
  -- Came through a link on Facebook or Instagram, which includes ads.
  from_meta boolean not null,
  created_at timestamptz not null default now(),
  user_id uuid references public.profiles (id) on delete set null,
  entered_at timestamptz,
  joined_at timestamptz, -- A group.
  matched_at timestamptz,
  wrote_at timestamptz
);
create index visits_recent on public.visits (created_at);
create index visits_user on public.visits (user_id);

create function public.count_visit(p_id uuid, p_from_meta boolean) returns void
language plpgsql set search_path = '' as $$
begin
  -- Anyone can call this, so a flood must not fill the database.
  if (select count(*) from public.visits where created_at > now() - interval '1 minute') >= 600 then return; end if;
  insert into public.visits (id, from_meta) values (p_id, p_from_meta)
  on conflict (id) do update set from_meta = true where excluded.from_meta and not public.visits.from_meta;
end;
$$;

create function public.visit_entered(p_id uuid, p_user uuid) returns void
language sql set search_path = '' as $$
  update public.visits set user_id = p_user, entered_at = now() where id = p_id and entered_at is null;
$$;

create function public.note_joined() returns trigger
language plpgsql set search_path = '' as $$
declare
  room_kind public.room_kind := (select kind from public.rooms where id = new.room_id);
begin
  if room_kind = 'public' then
    update public.visits set joined_at = now() where user_id = new.user_id and joined_at is null;
  elsif room_kind = 'match' then
    update public.visits set matched_at = now() where user_id = new.user_id and matched_at is null;
  end if;
  return null;
end;
$$;
create trigger note_joined after insert on public.room_members
for each row execute function public.note_joined();

create function public.note_wrote() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.visits set wrote_at = now() where user_id = new.user_id and wrote_at is null;
  return null;
end;
$$;
create trigger note_wrote after insert on public.messages
for each row execute function public.note_wrote();

-- Each visit counts on the day it began.
create view public.visit_days as
  select (created_at at time zone 'Asia/Baghdad')::date::text as day, from_meta,
    count(*)::int as visits, count(entered_at)::int as entered, count(joined_at)::int as joined,
    count(matched_at)::int as matched, count(wrote_at)::int as wrote
  from public.visits group by 1, 2;

create function public.recent_visits() returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  perform public.require_admin();
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.day desc, x.from_meta desc), '[]')
    from (select * from public.visit_days order by day desc, from_meta desc limit 28) x
  );
end;
$$;

-- The same as before, and forgets old visits.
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
  delete from public.visits where created_at < now() - interval '90 days';
  update public.bans set ip_hash = null, ip_expires_at = null where ip_expires_at < now();
end;
$$;
