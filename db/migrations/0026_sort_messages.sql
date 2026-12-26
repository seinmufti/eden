-- The same as before, and also by how many messages: 'most' or 'fewest' first.
create or replace function public.past_chats(p_sort text, p_until timestamptz, p_page int) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  found uuid[];
begin
  perform public.require_admin();
  found := array(
    select r.id from public.rooms r
    where r.kind = 'match' and r.ended_at <= coalesce(p_until, now())
      and r.created_at >= (select review_from from public.upkeep)
    order by
      case p_sort when 'longest' then r.created_at - r.ended_at when 'shortest' then r.ended_at - r.created_at end,
      case when p_sort in ('most', 'fewest') then
        (select count(*) from public.messages m where m.room_id = r.id) * case p_sort when 'most' then -1 else 1 end end,
      r.created_at desc, r.id
    limit 50 offset 50 * (greatest(p_page, 1) - 1));
  return (
    select coalesce(jsonb_agg(c order by array_position(found, (c->>'id')::uuid)), '[]')
    from jsonb_array_elements(public.match_chats(found)) c);
end;
$$;
