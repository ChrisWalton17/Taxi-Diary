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
