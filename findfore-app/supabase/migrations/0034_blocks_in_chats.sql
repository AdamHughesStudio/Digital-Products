-- PlusFore: blocking someone you are already in a game with.
--
-- Blocking (0023) ends the friendship and withdraws pending requests, but two golfers who are both
-- confirmed in the same game stay in its chat. Taking either of them out of the game would also
-- take their place away, so instead the game chat keeps working for everyone, and neither of the
-- two sees the other's messages there. Direct messages between them are refused outright.

-- direct messages: friends only, and never while a block stands either way. Blocking already ends the
-- friendship and stops new ones, so this is a second lock on the same door.
create or replace function public.can_message_friend(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.are_friends(auth.uid(), other) and not public.is_blocked(auth.uid(), other);
$$;
revoke execute on function public.can_message_friend(uuid) from anon, public;
grant execute on function public.can_message_friend(uuid) to authenticated;

-- a golfer you have blocked, or who has blocked you, is not shown in a game chat you share. Your own
-- messages and direct chats are unchanged. Live updates follow this too, as they respect these rules.
create or replace function public.hidden_by_block(sender uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select sender <> auth.uid() and public.is_blocked(auth.uid(), sender);
$$;
revoke execute on function public.hidden_by_block(uuid) from anon, public;
grant execute on function public.hidden_by_block(uuid) to authenticated;

drop policy if exists "read your own conversations" on public.messages;
create policy "read your own conversations" on public.messages
  for select to authenticated using (
    (game_id is not null and public.in_game_chat(game_id, auth.uid()) and not public.hidden_by_block(sender_id))
    or auth.uid() in (dm_low, dm_high)
  );

-- the app icon's number leaves out game chat messages from someone either side has blocked
create or replace function public.badge_count(who uuid) returns integer
language sql stable security definer set search_path = public as $$
  select (
    (select count(*) from public.messages m
      where m.sender_id <> who and m.created_at > now() - interval '30 days'
        and ((m.game_id is not null and public.in_game_chat(m.game_id, who) and not public.is_blocked(who, m.sender_id))
          or who in (m.dm_low, m.dm_high))
        and m.created_at > coalesce((select r.last_read_at from public.conversation_reads r where r.user_id = who and r.conv = m.conv), '-infinity'))
    + (select count(*) from public.game_requests r join public.games g on g.id = r.game_id
        where r.status = 'pending' and not g.cancelled and g.tee_time > now()
          and ((r.kind = 'request' and g.host_id = who) or (r.kind = 'invite' and r.golfer_id = who)))
    + (select count(*) from public.friendships f where f.addressee = who and f.status = 'pending')
  )::integer;
$$;
revoke execute on function public.badge_count(uuid) from anon, public, authenticated;
grant execute on function public.badge_count(uuid) to service_role;
