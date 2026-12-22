create table if not exists public.grinch_games (
  room_id text primary key references public.rooms(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.grinch_player_secrets (
  room_id text not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('Grinch', 'Santa', 'Elf')),
  role_seen boolean not null default false,
  is_alive boolean not null default true,
  points integer not null default 0,
  vote_target uuid references auth.users(id),
  primary key (room_id, user_id)
);

create table if not exists public.grinch_round_secrets (
  room_id text not null references public.rooms(id) on delete cascade,
  round_number integer not null,
  grinch_user_id uuid not null references auth.users(id),
  santa_user_id uuid not null references auth.users(id),
  stolen_user_id uuid references auth.users(id),
  saved_user_id uuid references auth.users(id),
  primary key (room_id, round_number)
);

alter table public.grinch_games enable row level security;
alter table public.grinch_player_secrets enable row level security;
alter table public.grinch_round_secrets enable row level security;

revoke all on public.grinch_games from anon, authenticated;
revoke all on public.grinch_player_secrets from anon, authenticated;
revoke all on public.grinch_round_secrets from anon, authenticated;
grant select on public.grinch_games to authenticated;
grant select on public.grinch_player_secrets to authenticated;

drop policy if exists "Room members can read public Grinch game state" on public.grinch_games;
create policy "Room members can read public Grinch game state"
  on public.grinch_games for select to authenticated
  using (public.is_room_member(room_id));

drop policy if exists "Players can read only their own Grinch secret" on public.grinch_player_secrets;
create policy "Players can read only their own Grinch secret"
  on public.grinch_player_secrets for select to authenticated
  using (user_id = auth.uid() and public.is_room_member(room_id));

create or replace function public.start_grinch_game(target_room text, game_rules jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_state jsonb;
  v_players jsonb;
  v_count integer;
  v_existing_phase text;
  v_rules jsonb;
  v_key text;
  v_value integer;
begin
  perform pg_advisory_xact_lock(hashtext(target_room));

  if auth.uid() is null or not public.is_room_member(target_room) then
    raise exception 'You must be enrolled in this room to start the Grinch game.';
  end if;

  select count(*) into v_count
  from public.room_members
  where room_id = target_room;
  if v_count < 4 then
    raise exception 'At least 4 enrolled members are required.';
  end if;

  select state ->> 'phase' into v_existing_phase
  from public.grinch_games
  where room_id = target_room
  for update;
  if v_existing_phase is not null and v_existing_phase not in ('result', 'finished') then
    raise exception 'A Grinch game is already in progress.';
  end if;

  v_rules := jsonb_build_object(
    'grinchSurvive', coalesce((game_rules ->> 'grinchSurvive')::integer, 40),
    'grinchSteal', coalesce((game_rules ->> 'grinchSteal')::integer, 20),
    'santaSave', coalesce((game_rules ->> 'santaSave')::integer, 35),
    'correctVote', coalesce((game_rules ->> 'correctVote')::integer, 25),
    'memberWinBonus', coalesce((game_rules ->> 'memberWinBonus')::integer, 15),
    'wrongVotePenalty', coalesce((game_rules ->> 'wrongVotePenalty')::integer, 0)
  );
  for v_key, v_value in select key, value::text::integer from jsonb_each(v_rules)
  loop
    if v_value < 0 or v_value > 10000 then
      raise exception 'Point rules must be between 0 and 10000.';
    end if;
  end loop;

  delete from public.grinch_round_secrets where room_id = target_room;
  delete from public.grinch_player_secrets where room_id = target_room;

  with shuffled as (
    select user_id, row_number() over (order by random()) as role_index
    from public.room_members
    where room_id = target_room
  )
  insert into public.grinch_player_secrets (room_id, user_id, role)
  select target_room, user_id,
    case role_index when 1 then 'Grinch' when 2 then 'Santa' else 'Elf' end
  from shuffled;

  insert into public.grinch_round_secrets (room_id, round_number, grinch_user_id, santa_user_id)
  select target_room, 1,
    (select user_id from public.grinch_player_secrets where room_id = target_room and role = 'Grinch'),
    (select user_id from public.grinch_player_secrets where room_id = target_room and role = 'Santa');

  select jsonb_agg(
    jsonb_build_object(
      'userId', member.user_id,
      'name', member.nickname,
      'alive', true,
      'points', 0
    ) order by member.joined_at
  ) into v_players
  from public.room_members as member
  where member.room_id = target_room;

  v_state := jsonb_build_object(
    'phase', 'reveal',
    'round', 1,
    'rules', v_rules,
    'players', v_players,
    'result', null
  );
  insert into public.grinch_games (room_id, state, updated_at)
  values (target_room, v_state, now())
  on conflict (room_id) do update
    set state = excluded.state, updated_at = excluded.updated_at
  returning state into v_state;

  return v_state;
end;
$$;

create or replace function public.acknowledge_grinch_role(target_room text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_state jsonb;
  v_unseen integer;
begin
  if auth.uid() is null or not public.is_room_member(target_room) then
    raise exception 'You must be enrolled in this room.';
  end if;

  select state into v_state from public.grinch_games
  where room_id = target_room for update;
  if not found or v_state ->> 'phase' <> 'reveal' then
    raise exception 'The role reveal is no longer active.';
  end if;

  update public.grinch_player_secrets
  set role_seen = true
  where room_id = target_room and user_id = auth.uid();
  if not found then
    raise exception 'You do not have a role in this game.';
  end if;

  select count(*) into v_unseen
  from public.grinch_player_secrets
  where room_id = target_room and not role_seen;
  if v_unseen = 0 then
    v_state := jsonb_set(v_state, '{phase}', '"grinch_turn"'::jsonb);
    update public.grinch_games set state = v_state, updated_at = now()
    where room_id = target_room;
  end if;

  return v_state;
end;
$$;

create or replace function public.steal_grinch_gift(target_room text, target_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_state jsonb;
  v_round integer;
  v_target_alive boolean;
begin
  if auth.uid() is null or not public.is_room_member(target_room) then
    raise exception 'You must be enrolled in this room.';
  end if;
  select state into v_state from public.grinch_games
  where room_id = target_room for update;
  if not found or v_state ->> 'phase' <> 'grinch_turn' then
    raise exception 'It is not the Grinch turn.';
  end if;
  if not exists (
    select 1 from public.grinch_player_secrets
    where room_id = target_room and user_id = auth.uid() and role = 'Grinch' and is_alive
  ) then
    raise exception 'Only the active Grinch can steal a gift.';
  end if;
  select is_alive into v_target_alive from public.grinch_player_secrets
  where room_id = target_room and user_id = target_user;
  if coalesce(v_target_alive, false) = false or target_user = auth.uid() then
    raise exception 'Choose another active member.';
  end if;

  v_round := (v_state ->> 'round')::integer;
  update public.grinch_round_secrets
  set stolen_user_id = target_user
  where room_id = target_room and round_number = v_round;
  v_state := jsonb_set(v_state, '{phase}', '"santa_turn"'::jsonb);
  update public.grinch_games set state = v_state, updated_at = now()
  where room_id = target_room;
  return v_state;
end;
$$;

create or replace function public.save_grinch_gift(target_room text, target_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_state jsonb;
  v_target_alive boolean;
begin
  if auth.uid() is null or not public.is_room_member(target_room) then
    raise exception 'You must be enrolled in this room.';
  end if;
  select state into v_state from public.grinch_games
  where room_id = target_room for update;
  if not found or v_state ->> 'phase' <> 'santa_turn' then
    raise exception 'It is not Santa’s turn.';
  end if;
  if not exists (
    select 1 from public.grinch_player_secrets
    where room_id = target_room and user_id = auth.uid() and role = 'Santa' and is_alive
  ) then
    raise exception 'Only the active Santa can save a gift.';
  end if;
  select is_alive into v_target_alive from public.grinch_player_secrets
  where room_id = target_room and user_id = target_user;
  if coalesce(v_target_alive, false) = false then
    raise exception 'Choose an active member.';
  end if;

  update public.grinch_round_secrets
  set saved_user_id = target_user
  where room_id = target_room and round_number = (v_state ->> 'round')::integer;
  v_state := jsonb_set(v_state, '{phase}', '"vote"'::jsonb);
  update public.grinch_games set state = v_state, updated_at = now()
  where room_id = target_room;
  return v_state;
end;
$$;

create or replace function public.submit_grinch_vote(target_room text, target_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_state jsonb;
  v_round integer;
  v_voter_alive boolean;
  v_target_alive boolean;
  v_active_count integer;
  v_vote_count integer;
  v_max_votes integer;
  v_suspects uuid[];
  v_grinch_id uuid;
  v_santa_id uuid;
  v_stolen_id uuid;
  v_saved_id uuid;
  v_wrong_id uuid;
  v_caught boolean;
  v_saved boolean;
  v_grinch_name text;
  v_wrong_name text;
  v_stolen_name text;
  v_tally jsonb;
  v_suspect_names jsonb;
  v_result jsonb;
  v_players jsonb;
  v_key text;
  v_value integer;
  v_rules jsonb;
begin
  if auth.uid() is null or not public.is_room_member(target_room) then
    raise exception 'You must be enrolled in this room.';
  end if;
  select state into v_state from public.grinch_games
  where room_id = target_room for update;
  if not found or v_state ->> 'phase' <> 'vote' then
    raise exception 'Voting is not open.';
  end if;

  select is_alive into v_voter_alive from public.grinch_player_secrets
  where room_id = target_room and user_id = auth.uid();
  if coalesce(v_voter_alive, false) = false then
    raise exception 'Only active members can vote.';
  end if;
  select is_alive into v_target_alive from public.grinch_player_secrets
  where room_id = target_room and user_id = target_user;
  if coalesce(v_target_alive, false) = false or target_user = auth.uid() then
    raise exception 'Choose another active member.';
  end if;
  update public.grinch_player_secrets
  set vote_target = target_user
  where room_id = target_room and user_id = auth.uid() and vote_target is null;
  if not found then
    raise exception 'Your vote has already been submitted.';
  end if;

  select count(*) into v_active_count
  from public.grinch_player_secrets
  where room_id = target_room and is_alive;
  select count(*) into v_vote_count
  from public.grinch_player_secrets
  where room_id = target_room and is_alive and vote_target is not null;
  if v_vote_count < v_active_count then
    return v_state;
  end if;

  v_round := (v_state ->> 'round')::integer;
  select grinch_user_id, santa_user_id, stolen_user_id, saved_user_id
  into v_grinch_id, v_santa_id, v_stolen_id, v_saved_id
  from public.grinch_round_secrets
  where room_id = target_room and round_number = v_round;

  select max(votes) into v_max_votes
  from (
    select vote_target, count(*)::integer as votes
    from public.grinch_player_secrets
    where room_id = target_room and is_alive and vote_target is not null
    group by vote_target
  ) as vote_counts;
  select array_agg(vote_target) into v_suspects
  from (
    select vote_target, count(*)::integer as votes
    from public.grinch_player_secrets
    where room_id = target_room and is_alive and vote_target is not null
    group by vote_target
  ) as vote_counts
  where votes = v_max_votes;

  v_caught := cardinality(v_suspects) = 1 and v_suspects[1] = v_grinch_id;
  v_wrong_id := case when cardinality(v_suspects) = 1 and not v_caught then v_suspects[1] else null end;
  v_saved := v_stolen_id is not null and v_saved_id = v_stolen_id;
  v_rules := v_state -> 'rules';

  if v_caught then
    update public.grinch_player_secrets set is_alive = false
    where room_id = target_room and user_id = v_grinch_id;
    update public.grinch_player_secrets
    set points = points + coalesce((v_rules ->> 'memberWinBonus')::integer, 15)
    where room_id = target_room and is_alive and user_id <> v_grinch_id;
    update public.grinch_player_secrets
    set points = points + coalesce((v_rules ->> 'correctVote')::integer, 25)
    where room_id = target_room and is_alive and vote_target = v_grinch_id;
  else
    update public.grinch_player_secrets
    set points = points + coalesce((v_rules ->> 'grinchSurvive')::integer, 40)
    where room_id = target_room and user_id = v_grinch_id;
    if v_stolen_id is not null and not v_saved then
      update public.grinch_player_secrets
      set points = points + coalesce((v_rules ->> 'grinchSteal')::integer, 20)
      where room_id = target_room and user_id = v_grinch_id;
      update public.grinch_player_secrets set is_alive = false
      where room_id = target_room and user_id = v_stolen_id;
    end if;
    if v_wrong_id is not null then
      update public.grinch_player_secrets set is_alive = false
      where room_id = target_room and user_id = v_wrong_id;
    end if;
    v_value := coalesce((v_rules ->> 'wrongVotePenalty')::integer, 0);
    if v_value > 0 then
      update public.grinch_player_secrets
      set points = points + v_value
      where room_id = target_room and is_alive and user_id <> v_grinch_id
        and user_id is distinct from v_wrong_id and vote_target <> v_grinch_id;
    end if;
  end if;

  if v_saved then
    update public.grinch_player_secrets
    set points = points + coalesce((v_rules ->> 'santaSave')::integer, 35)
    where room_id = target_room and user_id = v_santa_id;
  end if;

  select nickname into v_grinch_name from public.room_members
  where room_id = target_room and user_id = v_grinch_id;
  select nickname into v_wrong_name from public.room_members
  where room_id = target_room and user_id = v_wrong_id;
  select nickname into v_stolen_name from public.room_members
  where room_id = target_room and user_id = v_stolen_id;

  select coalesce(jsonb_object_agg(member.nickname, vote_counts.votes), '{}'::jsonb)
  into v_tally
  from (
    select vote_target, count(*)::integer as votes
    from public.grinch_player_secrets
    where room_id = target_room and vote_target is not null
    group by vote_target
  ) as vote_counts
  join public.room_members as member
    on member.room_id = target_room and member.user_id = vote_counts.vote_target;

  select coalesce(jsonb_agg(member.nickname order by member.nickname), '[]'::jsonb)
  into v_suspect_names
  from public.room_members as member
  where member.room_id = target_room and member.user_id = any(v_suspects);

  select jsonb_agg(
    jsonb_build_object(
      'userId', member.user_id,
      'name', member.nickname,
      'alive', player.is_alive,
      'points', player.points
    ) order by member.joined_at
  ) into v_players
  from public.grinch_player_secrets as player
  join public.room_members as member
    on member.room_id = target_room and member.user_id = player.user_id
  where player.room_id = target_room;

  v_result := jsonb_build_object(
    'caughtGrinch', v_caught,
    'grinchName', v_grinch_name,
    'wrongVoteTarget', coalesce(v_wrong_name, ''),
    'stolenTarget', coalesce(v_stolen_name, ''),
    'saved', v_saved,
    'tally', v_tally,
    'suspects', v_suspect_names
  );
  v_state := jsonb_set(v_state, '{phase}', '"result"'::jsonb);
  v_state := jsonb_set(v_state, '{players}', coalesce(v_players, '[]'::jsonb));
  v_state := jsonb_set(v_state, '{result}', v_result);
  update public.grinch_games set state = v_state, updated_at = now()
  where room_id = target_room;
  return v_state;
end;
$$;

revoke all on function public.start_grinch_game(text, jsonb) from public, anon;
revoke all on function public.acknowledge_grinch_role(text) from public, anon;
revoke all on function public.steal_grinch_gift(text, uuid) from public, anon;
revoke all on function public.save_grinch_gift(text, uuid) from public, anon;
revoke all on function public.submit_grinch_vote(text, uuid) from public, anon;
grant execute on function public.start_grinch_game(text, jsonb) to authenticated;
grant execute on function public.acknowledge_grinch_role(text) to authenticated;
grant execute on function public.steal_grinch_gift(text, uuid) to authenticated;
grant execute on function public.save_grinch_gift(text, uuid) to authenticated;
grant execute on function public.submit_grinch_vote(text, uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'grinch_games'
    ) then
    alter publication supabase_realtime add table public.grinch_games;
  end if;
end
$$;

notify pgrst, 'reload schema';
