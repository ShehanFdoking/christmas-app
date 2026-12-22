create extension if not exists pgcrypto;

create table if not exists public.rooms (
  id text primary key check (id ~ '^[A-Z0-9]{10}$'),
  name text not null,
  data jsonb not null default '{}'::jsonb,
  owner_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.room_members (
  id uuid primary key default gen_random_uuid(),
  room_id text not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null check (length(trim(nickname)) between 1 and 32),
  joined_at timestamptz not null default now(),
  unique (room_id, user_id),
  unique (room_id, nickname)
);

create or replace function public.is_room_member(target_room text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.room_members
    where room_id = target_room and user_id = auth.uid()
  );
$$;

create or replace function public.room_invite_exists(target_room text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.rooms where id = target_room);
$$;

alter table public.rooms enable row level security;
alter table public.room_members enable row level security;

grant select, insert, update on public.rooms to authenticated;
grant select, insert, update on public.room_members to authenticated;

drop policy if exists "Room members can read their room" on public.rooms;
create policy "Room members can read their room"
  on public.rooms for select to authenticated
  using (owner_id = auth.uid() or public.is_room_member(id));

drop policy if exists "Authenticated users can create rooms" on public.rooms;
create policy "Authenticated users can create rooms"
  on public.rooms for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "Room members can update their room" on public.rooms;
create policy "Room members can update their room"
  on public.rooms for update to authenticated
  using (owner_id = auth.uid() or public.is_room_member(id))
  with check (owner_id = auth.uid() or public.is_room_member(id));

drop policy if exists "Room members can read member list" on public.room_members;
create policy "Room members can read member list"
  on public.room_members for select to authenticated
  using (user_id = auth.uid() or public.is_room_member(room_id));

drop policy if exists "Users can enroll themselves" on public.room_members;
create policy "Users can enroll themselves"
  on public.room_members for insert to authenticated
  with check (user_id = auth.uid() and public.room_invite_exists(room_id));

drop policy if exists "Users can update their own membership" on public.room_members;
create policy "Users can update their own membership"
  on public.room_members for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'rooms'
    ) then
      alter publication supabase_realtime add table public.rooms;
    end if;

    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'room_members'
    ) then
      alter publication supabase_realtime add table public.room_members;
    end if;
  end if;
end
$$;

notify pgrst, 'reload schema';
