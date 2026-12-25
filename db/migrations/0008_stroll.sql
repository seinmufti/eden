-- The app is called Stroll. Same rules, new names.

create or replace function public.me() returns uuid
language sql stable set search_path = '' as $$
  select nullif(current_setting('stroll.me', true), '')::uuid
$$;

alter function public.enter_eden(uuid, text, text) rename to enter_stroll;

create or replace function public.finish_email(p_email text, p_hash text, p_current uuid, p_new uuid, p_nickname text, p_ip_hash text)
returns jsonb
language plpgsql set search_path = '' as $$
declare
  saved public.email_codes;
  who uuid;
  entered text;
begin
  select * into saved from public.email_codes where email = p_email for update;
  if not found or saved.expires_at < now() or saved.attempts >= 5 then
    return jsonb_build_object('result', 'wrong');
  end if;
  if saved.code_hash <> p_hash then
    update public.email_codes set attempts = attempts + 1 where email = p_email;
    return jsonb_build_object('result', 'wrong');
  end if;

  select user_id into who from public.accounts where email = p_email;
  if who is null then
    select id into who from public.profiles p
    where p.id = p_current and not exists (select 1 from public.accounts where user_id = p.id);
    if who is not null then
      if exists (select 1 from public.bans where user_id = who and (expires_at is null or expires_at > now())) then
        return jsonb_build_object('result', 'banned');
      end if;
    elsif p_nickname is null then
      return jsonb_build_object('result', 'new');
    else
      entered := public.enter_stroll(p_new, p_nickname, p_ip_hash);
      if entered <> 'ok' then return jsonb_build_object('result', entered); end if;
      who := p_new;
    end if;
    insert into public.accounts (user_id, email) values (who, p_email);
  end if;
  delete from public.email_codes where email = p_email;
  return jsonb_build_object('result', 'ok', 'user', who);
end;
$$;
