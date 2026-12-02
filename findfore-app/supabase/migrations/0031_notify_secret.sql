-- PlusFore: /api/notify only accepts calls that carry the shared secret in the x-plusfore-secret
-- header. The secret is kept in Supabase Vault under the name notify_secret, never in this file:
--
--   select vault.create_secret('<the same value as NOTIFY_SECRET on Vercel>', 'notify_secret');
--
-- Until that secret exists the header is simply left out, which the server accepts only while
-- NOTIFY_SECRET is not set there either.

-- The headers every call to /api/notify sends. Only the functions below use it.
create or replace function public.notify_headers() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  secret text;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'notify_secret' limit 1;
  return jsonb_strip_nulls(jsonb_build_object('Content-Type', 'application/json', 'x-plusfore-secret', secret));
end $$;
revoke execute on function public.notify_headers() from anon, public, authenticated;

-- as in 0005, now with the secret
create or replace function public.push_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare ref jsonb;
begin
  -- only which record changed is sent; the server reads the record itself
  if tg_table_name = 'friendships' then
    ref := jsonb_build_object('requester', new.requester, 'addressee', new.addressee);
  else
    ref := jsonb_build_object('id', new.id);
  end if;
  perform net.http_post(
    url := 'https://findfore-app.vercel.app/api/notify',
    body := jsonb_build_object('type', tg_table_name, 'ref', ref),
    headers := public.notify_headers(),
    timeout_milliseconds := 8000
  );
  return new;
end $$;
revoke execute on function public.push_event() from anon, public, authenticated;

-- the evening reminders job, replaced under the same name so it sends the secret too
select cron.schedule('findfore-game-reminders', '0 17 * * *', $$
  select net.http_post(
    url := 'https://findfore-app.vercel.app/api/notify',
    body := '{"type": "reminders"}'::jsonb,
    headers := public.notify_headers(),
    timeout_milliseconds := 20000
  );
$$);
