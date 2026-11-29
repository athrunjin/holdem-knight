-- What a linked player reads of a game: a copy for each player in it (ADR 0055).
--
-- A copy is cut by the host's app from the game's summary, and written whenever the summary is.
-- It holds the player's own row, the transfers they are part of, with the name of the other side,
-- and the terms the game was played under; nothing of any other player, and nothing of what the
-- game brought the host. Like a summary it is no part of a backup, and can be made again at any
-- time. Nothing is worked out here: the database only holds who may read which copy.

create table public.player_game_views (
  organizer_id uuid not null,
  game_id text collate "C" not null check (game_id <> ''),
  player_id text collate "C" not null check (player_id <> ''),
  data jsonb not null,
  primary key (organizer_id, game_id, player_id),
  foreign key (organizer_id, game_id) references public.games (organizer_id, id) on delete cascade,
  foreign key (organizer_id, player_id)
    references public.players (organizer_id, id) on delete cascade,
  check (
    data ->> 'gameId' = game_id
    and data ->> 'organizerId' = organizer_id::text
    and data ->> 'playerId' = player_id
  )
);

-- For the copies of one record, which is what a linked account reads
create index player_game_views_by_player on public.player_game_views (organizer_id, player_id);

/**
 * Whether the signed-in account is linked to this record of a space. It reads the players with
 * the rights of its owner, so a policy that calls it never runs the policies of the players, and
 * the account needs no right to read them.
 */
create function public.is_linked_record(space uuid, record text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.players p
    where p.organizer_id = space
      and p.id = record
      and p.linked_user_id = (select auth.uid())
  )
$$;

revoke execute on function public.is_linked_record(uuid, text) from public, anon;
grant execute on function public.is_linked_record(uuid, text) to authenticated;

alter table public.player_game_views enable row level security;

revoke all on public.player_game_views from anon, authenticated;

grant select, insert, update, delete on public.player_game_views to authenticated;

-- The owner keeps the copies of their space
create policy "owner keeps the player game views" on public.player_game_views
for all to authenticated
using (public.has_role(organizer_id, array['owner']))
with check (public.has_role(organizer_id, array['owner']));

-- An account linked to a record reads that record's copies, and writes none
create policy "linked account reads its game views" on public.player_game_views
for select to authenticated
using (public.is_linked_record(organizer_id, player_id));
