-- Taxi Diary: run this script in Supabase SQL Editor.
create extension if not exists pgcrypto;
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  daily_goal numeric(12,2) not null default 8000,
  weekly_goal numeric(12,2),
  monthly_goal numeric(12,2),
  created_at timestamptz not null default now()
);
create table if not exists public.shifts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  start_odometer numeric(12,1) not null,
  end_odometer numeric(12,1),
  paused_ms bigint not null default 0,
  paused_at timestamptz,
  orders integer not null default 0,
  card numeric(12,2) not null default 0,
  cash numeric(12,2) not null default 0,
  yandex_bonus numeric(12,2) not null default 0,
  tips numeric(12,2) not null default 0,
  yandex_fee numeric(12,2) not null default 0,
  park_fee numeric(12,2) not null default 0,
  self_employed_tax numeric(12,2) not null default 0,
  status text not null default 'active' check (status in ('active','paused','done')),
  created_at timestamptz not null default now()
);
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references public.shifts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('Топливо','Питание','Мойка','Штраф')),
  amount numeric(12,2) not null check (amount > 0),
  note text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.shifts enable row level security;
alter table public.expenses enable row level security;
drop policy if exists "profiles own rows" on public.profiles;
drop policy if exists "shifts own rows" on public.shifts;
drop policy if exists "expenses own rows" on public.expenses;
create policy "profiles own rows" on public.profiles for all using (auth.uid() = id) with check (auth.uid() = id);
create policy "shifts own rows" on public.shifts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "expenses own rows" on public.expenses for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Allow the Supabase client roles to access these tables; RLS still limits each user to their own rows.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles, public.shifts, public.expenses to authenticated;

-- Create profile rows for users who registered before the trigger was installed.
insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin insert into public.profiles(id) values (new.id); return new; end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();
-- Taxi Diary 1.1 beta migration: run once in Supabase SQL Editor.
alter table public.shifts add column if not exists weather text check (weather is null or weather in ('Сухое','Снег','Дождь','Ливень','Гололёд','Туман'));
alter table public.shifts add column if not exists rating smallint check (rating is null or rating between 1 and 5);
alter table public.profiles add column if not exists display_name text;

-- Restore pause timestamps and repair legacy NULL pause durations.
alter table public.shifts add column if not exists paused_at timestamptz;
update public.shifts set paused_ms = 0 where paused_ms is null;
alter table public.shifts alter column paused_ms set default 0;
alter table public.shifts alter column paused_ms set not null;

-- Taxi Diary 2.1 Release: global maintenance mode controlled by the VK developer bot.
create table if not exists public.app_settings (
  id text primary key,
  maintenance_mode boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text
);
insert into public.app_settings (id, maintenance_mode)
values ('global', false)
on conflict (id) do nothing;
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select, insert, update on public.app_settings to service_role;

-- Taxi Diary 2.2: achievement history and granular VK notification preferences.
alter table public.profiles
  add column if not exists vk_achievement_notifications boolean not null default false,
  add column if not exists vk_pause_notifications boolean not null default false;
create table if not exists public.user_achievements (
  user_id uuid not null references auth.users(id) on delete cascade,
  achievement_id text not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);
alter table public.user_achievements enable row level security;
drop policy if exists "users read own achievements" on public.user_achievements;
create policy "users read own achievements" on public.user_achievements for select using (auth.uid() = user_id);
grant select on public.user_achievements to authenticated;
grant select, insert, update, delete on public.user_achievements to service_role;

-- Store the driver's IANA timezone so VK analytics uses the same calendar as the app.
alter table public.profiles
  add column if not exists time_zone text not null default 'UTC';
