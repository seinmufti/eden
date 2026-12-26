-- 1-on-1 chats are kept, and admins can page back through them.

create index rooms_matches on public.rooms (created_at desc) where kind = 'match';

-- The finished ones, 50 at a time: those that began before p_before, or the newest.
-- Takes over from search_chats, which only the release before this one uses.
create function public.past_chats(p_before timestamptz) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  perform public.require_admin();
  return public.match_chats(array(
    select r.id from public.rooms r
    where r.kind = 'match' and r.ended_at is not null
      and r.created_at >= (select review_from from public.upkeep)
      and (p_before is null or r.created_at < p_before)
    order by r.created_at desc limit 50));
end;
$$;

-- The same as before, but only 1-on-1 chats from before people were told about reviews are deleted.
create or replace function public.clean_up() returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.match_queue where last_seen < now() - public.presence_window();
  update public.rooms r set ended_at = now()
  where r.kind = 'match' and r.ended_at is null and exists (
    select 1 from public.room_members m
    where m.room_id = r.id and m.last_seen < now() - public.presence_window());
  delete from public.rooms
  where kind = 'match' and ended_at < now() - interval '50 hours'
    and created_at < (select review_from from public.upkeep);
  delete from public.messages m using public.rooms r
  where r.id = m.room_id and r.kind = 'public' and m.created_at < now() - interval '30 days';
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
