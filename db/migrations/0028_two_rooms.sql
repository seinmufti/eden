-- One public room to type in and one to talk in, in place of the topic rooms.
-- Those are closed, not deleted: clear ended_at to bring one back.

alter table public.rooms add column voice boolean not null default false;
update public.rooms set ended_at = now() where kind = 'public' and ended_at is null;
insert into public.rooms (kind, name, voice) values ('public', 'Public voice', true), ('public', 'Public chat', false);

create or replace function public.list_rooms() returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  perform public.require_active();
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.voice desc, x.name), '[]') from (
      select r.id, r.name, r.voice, public.room_limit() as "limit",
        (select count(*) from public.room_members m
         where m.room_id = r.id and m.last_seen > now() - public.presence_window()) as people
      from public.rooms r where r.kind = 'public' and r.ended_at is null
    ) x
  );
end;
$$;

-- The same as before, but not into a closed room.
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
  if (select count(*) from public.room_members m
      where m.room_id = p_room and m.user_id <> me
        and m.last_seen > now() - public.presence_window()) >= public.room_limit() then
    raise exception 'full';
  end if;
  insert into public.room_members (room_id, user_id) values (p_room, me)
  on conflict (room_id, user_id) do update set last_seen = now();
end;
$$;

-- The same as before, but a public room has to be the voice one.
create or replace function public.voice_access(p_room uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  me uuid := public.require_active();
begin
  return (
    select jsonb_build_object('user_id', me, 'nickname', p.nickname, 'kind', r.kind)
    from public.rooms r
    join public.room_members m on m.room_id = r.id and m.user_id = me
    join public.profiles p on p.id = me
    where r.id = p_room and r.ended_at is null and (r.voice or r.match_mode = 'voice')
  );
end;
$$;
