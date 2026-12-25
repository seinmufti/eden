-- What people say would make Stroll better. Also emailed when that is set up.

create table public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete set null,
  author_name text not null,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index feedback_recent on public.feedback (created_at desc);
create index feedback_by_user on public.feedback (user_id);

-- Returns the sender's name, for the email.
create function public.send_feedback(p_body text) returns text
language plpgsql set search_path = '' as $$
declare
  me uuid := public.require_active();
  text_body text := btrim(p_body, E' \t\r\n');
  author text;
begin
  if text_body is null or char_length(text_body) not between 1 and 2000 then raise exception 'bad_message'; end if;
  perform pg_advisory_xact_lock(hashtextextended('feedback', 0));
  -- The second limit keeps a flood of guests from using up the day's emails.
  if (select count(*) from public.feedback where user_id = me and created_at > now() - interval '10 minutes') >= 3
    or (select count(*) from public.feedback where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'slow_down';
  end if;
  select nickname into author from public.profiles where id = me;
  insert into public.feedback (user_id, author_name, body) values (me, author, text_body);
  return author;
end;
$$;

create function public.recent_feedback() returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  perform public.require_admin();
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]') from (
      select id, author_name, body, created_at from public.feedback order by created_at desc limit 100
    ) x
  );
end;
$$;
