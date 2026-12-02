-- PlusFore: admins can take down a single message, rather than only banning its sender. Phones drop
-- it on their next sync, as it's no longer in the account's messages. The report keeps its copy.

create or replace function public.admin_remove_message(msg uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only';
  end if;
  delete from public.messages where id = msg;
  return found;
end $$;

revoke all on function public.admin_remove_message(uuid) from public, anon;
grant execute on function public.admin_remove_message(uuid) to authenticated;
