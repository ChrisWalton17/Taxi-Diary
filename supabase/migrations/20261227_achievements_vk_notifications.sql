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
grant select, insert on public.user_achievements to service_role;
