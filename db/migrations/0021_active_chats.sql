-- The 1-on-1 chats going on right now, for admins. Ones where somebody has gone are ended first,
-- by the same rule as in clean_up, or they'd look active until the next clean-up.
create function public.active_chats() returns jsonb
language plpgsql set search_path = '' as $$
begin
  perform public.require_admin();
  update public.rooms r set ended_at = now()
  where r.kind = 'match' and r.ended_at is null and exists (
    select 1 from public.room_members m
    where m.room_id = r.id and m.last_seen < now() - public.presence_window());
  return public.match_chats(array(
    select r.id from public.rooms r
    where r.kind = 'match' and r.ended_at is null
      and r.created_at >= (select review_from from public.upkeep)));
end;
$$;
