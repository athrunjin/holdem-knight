-- A record assigned to an account by its code (ADR 0056).
--
-- A host assigns one of their player records to an account by the account's code. The account
-- confirms, and only then is the record linked (`players.linked_user_id`), which is what opens its
-- copies to the account (ADR 0055). Either side can end it: the host withdraws a request or
-- cancels an assignment, the account declines a request or leaves a record. A record has at most
-- one account at a time and an account at most one record in a space, pending or confirmed alike.
-- Every step is logged.
--
-- Nothing here changes a table, policy, function or trigger of the earlier migrations. Everything
-- is done by the functions below, which hold the rules; the app can read its rows and write none.

------------------------------------------------------------------------------------------------
-- Tables
------------------------------------------------------------------------------------------------

-- One row for each current assignment, pending or confirmed. A confirmed row is mirrored in the
-- record's `linked_user_id` by the function that confirms it, and cleared with it.
create table public.record_assignments (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null,
  player_id text collate "C" not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null check (status in ('pending', 'confirmed')),
  assigned_at timestamptz not null default now(),
  confirmed_at timestamptz,
  foreign key (organizer_id, player_id)
    references public.players (organizer_id, id) on delete cascade,
  -- A record has at most one account, and an account at most one record in a space
  unique (organizer_id, player_id),
  unique (organizer_id, user_id),
  -- The host's own record is its owner's (ADR 0051) and is never assigned
  check (player_id <> 'organizer'),
  check ((status = 'confirmed') = (confirmed_at is not null))
);

-- For the requests and records of one account
create index record_assignments_by_user on public.record_assignments (user_id);

-- Who did what, when, to which record and for which account. The account is kept by its ID with
-- no foreign key, so the log outlives it; it goes with its space.
create table public.record_assignment_log (
  id bigint generated always as identity primary key,
  organizer_id uuid not null references public.organizers (id) on delete cascade,
  player_id text collate "C" not null,
  -- The account assigned
  user_id uuid not null,
  -- The account that did it: the space's owner or the account assigned
  actor uuid not null,
  action text not null
    check (action in ('assign', 'confirm', 'decline', 'withdraw', 'cancel', 'leave')),
  at timestamptz not null default now()
);

create index record_assignment_log_by_space on public.record_assignment_log (organizer_id, at);

alter table public.record_assignments enable row level security;
alter table public.record_assignment_log enable row level security;

revoke all on public.record_assignments, public.record_assignment_log from anon, authenticated;

-- Read by the owner of the space and by the account it is addressed to; written by no one but the
-- functions below. The log is read by no account: only the dashboard and the service role.
grant select on public.record_assignments to authenticated;

create policy "owner reads the space's assignments" on public.record_assignments
for select to authenticated
using (public.has_role(organizer_id, array['owner']));

create policy "account reads the assignments addressed to it" on public.record_assignments
for select to authenticated
using (user_id = (select auth.uid()));

------------------------------------------------------------------------------------------------
-- Functions
--
-- Each runs with the rights of its owner and checks who calls it. Each one that changes state
-- first locks its space, so two of them never interleave in one space. What may come of a call
-- comes back as text, which the app maps; only a call no one should make raises.
------------------------------------------------------------------------------------------------

/**
 * Finds the account a host typed the code of, for the owner of a space. The code is read without
 * spaces or dashes and in upper case. No row when no account has it; otherwise its name and how
 * it stands to the space: `own` (a member of it), `pending` or `linked` (it has `player_id` here
 * already), or `available`.
 */
create function public.account_by_code(space uuid, code text)
returns table (display_name text, state text, player_id text)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  account public.profiles%rowtype;
  held public.record_assignments%rowtype;
  linked text;
begin
  if me is null or not public.has_role(space, array['owner']) then
    raise exception 'Only the owner of a space looks up an account to assign to'
      using errcode = 'insufficient_privilege';
  end if;

  select * into account from public.profiles p
  where p.code = upper(regexp_replace(coalesce(account_by_code.code, ''), '[[:space:]-]', '', 'g'));
  if account.id is null then
    return;
  end if;

  if exists (
    select 1 from public.organizer_members m where m.organizer_id = space and m.user_id = account.id
  ) then
    return query select account.display_name, 'own'::text, null::text;
    return;
  end if;

  select * into held from public.record_assignments a
  where a.organizer_id = space and a.user_id = account.id;
  if held.id is not null then
    return query select account.display_name,
      case when held.status = 'pending' then 'pending' else 'linked' end, held.player_id::text;
    return;
  end if;

  select p.id into linked from public.players p
  where p.organizer_id = space and p.linked_user_id = account.id;
  if linked is not null then
    return query select account.display_name, 'linked'::text, linked;
    return;
  end if;

  return query select account.display_name, 'available'::text, null::text;
end;
$$;

/**
 * The owner of a space assigns one of its records to the account with this code. Refused, in this
 * order: `closed` (the space is being deleted), `own-record` (the host's own), `no-record` (not on
 * the server), `no-account`, `own` (a member of the space), `record-taken` (the record has an
 * account), `account-taken` (the account has a record here). Otherwise the request waits for the
 * account: `assigned`.
 */
create function public.assign_record(space uuid, record text, code text) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  target uuid;
begin
  if me is null or not public.has_role(space, array['owner']) then
    raise exception 'Only the owner of a space assigns its records'
      using errcode = 'insufficient_privilege';
  end if;
  if (select o.deleted_at from public.organizers o where o.id = space for no key update)
    is not null then
    return 'closed';
  end if;

  if record = 'organizer' then
    return 'own-record';
  end if;
  if not exists (select 1 from public.players p where p.organizer_id = space and p.id = record) then
    return 'no-record';
  end if;

  select p.id into target from public.profiles p
  where p.code = upper(regexp_replace(coalesce(assign_record.code, ''), '[[:space:]-]', '', 'g'));
  if target is null then
    return 'no-account';
  end if;
  if exists (
    select 1 from public.organizer_members m where m.organizer_id = space and m.user_id = target
  ) then
    return 'own';
  end if;

  if exists (
    select 1 from public.record_assignments a where a.organizer_id = space and a.player_id = record
  ) or exists (
    select 1 from public.players p
    where p.organizer_id = space and p.id = record and p.linked_user_id is not null
  ) then
    return 'record-taken';
  end if;
  if exists (
    select 1 from public.record_assignments a where a.organizer_id = space and a.user_id = target
  ) or exists (
    select 1 from public.players p where p.organizer_id = space and p.linked_user_id = target
  ) then
    return 'account-taken';
  end if;

  insert into public.record_assignments (organizer_id, player_id, user_id, status)
  values (space, record, target, 'pending');
  insert into public.record_assignment_log (organizer_id, player_id, user_id, actor, action)
  values (space, record, target, me, 'assign');
  return 'assigned';
end;
$$;

/**
 * The owner withdraws a request the account has not confirmed: `withdrawn`. The request is named by
 * its ID, as the page that shows it read it, so a page left open over a reassignment never ends
 * another account's: `changed` when that request is not waiting any more.
 */
create function public.withdraw_assignment(space uuid, assignment uuid) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  target uuid;
  record text;
begin
  if me is null or not public.has_role(space, array['owner']) then
    raise exception 'Only the owner of a space withdraws its assignments'
      using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.organizers o where o.id = space for no key update;

  delete from public.record_assignments a
  where a.organizer_id = space and a.id = assignment and a.status = 'pending'
  returning a.user_id, a.player_id into target, record;
  if target is null then
    return 'changed';
  end if;
  insert into public.record_assignment_log (organizer_id, player_id, user_id, actor, action)
  values (space, record, target, me, 'withdraw');
  return 'withdrawn';
end;
$$;

/**
 * The owner cancels a confirmed assignment, named by its ID as `withdraw_assignment` names one, and
 * unlinks the record: `cancelled`, else `changed`.
 */
create function public.cancel_assignment(space uuid, assignment uuid) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  target uuid;
  record text;
begin
  if me is null or not public.has_role(space, array['owner']) then
    raise exception 'Only the owner of a space cancels its assignments'
      using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.organizers o where o.id = space for no key update;

  delete from public.record_assignments a
  where a.organizer_id = space and a.id = assignment and a.status = 'confirmed'
  returning a.user_id, a.player_id into target, record;
  if target is null then
    return 'changed';
  end if;
  update public.players p set linked_user_id = null
  where p.organizer_id = space and p.id = record and p.linked_user_id = target;
  insert into public.record_assignment_log (organizer_id, player_id, user_id, actor, action)
  values (space, record, target, me, 'cancel');
  return 'cancelled';
end;
$$;

/**
 * The account a request is addressed to confirms it, and the record is linked to it: `confirmed`.
 * `gone` when there is no such request for the account (withdrawn meanwhile, or not its own), or
 * its space is being deleted.
 */
create function public.confirm_assignment(assignment uuid) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  space uuid;
  held_record text;
  n integer;
begin
  if me is null then
    raise exception 'Only a signed-in account confirms an assignment'
      using errcode = 'insufficient_privilege';
  end if;
  select a.organizer_id into space from public.record_assignments a
  where a.id = assignment and a.user_id = me;
  if space is null then
    return 'gone';
  end if;
  if (select o.deleted_at from public.organizers o where o.id = space for no key update)
    is not null then
    return 'gone';
  end if;

  update public.record_assignments a set status = 'confirmed', confirmed_at = now()
  where a.id = assignment and a.user_id = me and a.status = 'pending'
  returning a.player_id into held_record;
  if held_record is null then
    return 'gone';
  end if;
  update public.players p set linked_user_id = me
  where p.organizer_id = space and p.id = held_record and p.linked_user_id is null;
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'The record is linked to an account already'
      using errcode = 'unique_violation';
  end if;
  insert into public.record_assignment_log (organizer_id, player_id, user_id, actor, action)
  values (space, held_record, me, me, 'confirm');
  return 'confirmed';
end;
$$;

/** The account declines a request addressed to it: `declined`, else `gone`. */
create function public.decline_assignment(assignment uuid) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  space uuid;
  held_record text;
begin
  if me is null then
    raise exception 'Only a signed-in account declines an assignment'
      using errcode = 'insufficient_privilege';
  end if;
  select a.organizer_id into space from public.record_assignments a
  where a.id = assignment and a.user_id = me;
  if space is null then
    return 'gone';
  end if;
  perform 1 from public.organizers o where o.id = space for no key update;

  delete from public.record_assignments a
  where a.id = assignment and a.user_id = me and a.status = 'pending'
  returning a.player_id into held_record;
  if held_record is null then
    return 'gone';
  end if;
  insert into public.record_assignment_log (organizer_id, player_id, user_id, actor, action)
  values (space, held_record, me, me, 'decline');
  return 'declined';
end;
$$;

/** The account leaves a record it confirmed, which is unlinked: `left`, else `gone`. */
create function public.leave_record(assignment uuid) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  space uuid;
  held_record text;
begin
  if me is null then
    raise exception 'Only a signed-in account leaves a record'
      using errcode = 'insufficient_privilege';
  end if;
  select a.organizer_id into space from public.record_assignments a
  where a.id = assignment and a.user_id = me;
  if space is null then
    return 'gone';
  end if;
  perform 1 from public.organizers o where o.id = space for no key update;

  delete from public.record_assignments a
  where a.id = assignment and a.user_id = me and a.status = 'confirmed'
  returning a.player_id into held_record;
  if held_record is null then
    return 'gone';
  end if;
  update public.players p set linked_user_id = null
  where p.organizer_id = space and p.id = held_record and p.linked_user_id = me;
  insert into public.record_assignment_log (organizer_id, player_id, user_id, actor, action)
  values (space, held_record, me, me, 'leave');
  return 'left';
end;
$$;

/**
 * The assignments of a space, oldest first, by their ID, with each account's name and code as
 * they are now.
 */
create function public.space_assignments(space uuid)
returns table (
  id uuid,
  player_id text,
  status text,
  display_name text,
  code text,
  assigned_at timestamptz,
  confirmed_at timestamptz
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.has_role(space, array['owner']) then
    raise exception 'Only the owner of a space reads its assignments'
      using errcode = 'insufficient_privilege';
  end if;
  return query
  select a.id, a.player_id::text, a.status, p.display_name, p.code, a.assigned_at, a.confirmed_at
  from public.record_assignments a
  join public.profiles p on p.id = a.user_id
  where a.organizer_id = space
  order by a.assigned_at, a.id;
end;
$$;

/**
 * The assignments addressed to the signed-in account, oldest first, with what it cannot read
 * itself: the name of the space's owner (as the owner shows it now), the record's name and
 * number, and how many settled games the record played there, from the first day to the last.
 * Nothing else of the space. A request of a space being deleted is left out; a record confirmed
 * there is still listed, so the account can leave it.
 *
 * What a host wrote into the books is read so that nothing in it can fail the call or reach the
 * account at any length: a number only where it is a whole number of up to 9 digits, names cut to
 * the 30 characters a name may have, and days only where they are written as days.
 */
create function public.my_assignments()
returns table (
  id uuid,
  organizer_id uuid,
  status text,
  host_name text,
  record_name text,
  record_number integer,
  games integer,
  first_day text,
  last_day text,
  assigned_at timestamptz,
  confirmed_at timestamptz
)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Only a signed-in account reads its assignments'
      using errcode = 'insufficient_privilege';
  end if;
  return query
  select a.id, a.organizer_id, a.status, left(owner.display_name, 30), left(r.data ->> 'name', 30),
    case when r.data ->> 'number' ~ '^[0-9]{1,9}$' then (r.data ->> 'number')::integer end,
    played.games, played.first_day, played.last_day, a.assigned_at, a.confirmed_at
  from public.record_assignments a
  join public.players r on r.organizer_id = a.organizer_id and r.id = a.player_id
  join public.organizers o on o.id = a.organizer_id
  join public.profiles owner on owner.id = o.owner_id
  cross join lateral (
    select count(*)::integer as games,
      min(s.day) filter (where s.day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')::text as first_day,
      max(s.day) filter (where s.day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')::text as last_day
    from public.game_summaries s
    where s.organizer_id = a.organizer_id
      and s.data -> 'players' @> jsonb_build_array(jsonb_build_object('playerId', a.player_id::text))
  ) played
  where a.user_id = me and (a.status = 'confirmed' or o.deleted_at is null)
  order by a.assigned_at, a.id;
end;
$$;

revoke execute on function
  public.account_by_code(uuid, text),
  public.assign_record(uuid, text, text),
  public.withdraw_assignment(uuid, uuid),
  public.cancel_assignment(uuid, uuid),
  public.confirm_assignment(uuid),
  public.decline_assignment(uuid),
  public.leave_record(uuid),
  public.space_assignments(uuid),
  public.my_assignments()
from public, anon;

grant execute on function
  public.account_by_code(uuid, text),
  public.assign_record(uuid, text, text),
  public.withdraw_assignment(uuid, uuid),
  public.cancel_assignment(uuid, uuid),
  public.confirm_assignment(uuid),
  public.decline_assignment(uuid),
  public.leave_record(uuid),
  public.space_assignments(uuid),
  public.my_assignments()
to authenticated;
