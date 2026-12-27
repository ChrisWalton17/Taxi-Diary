-- Store the driver's IANA timezone so VK analytics uses the same calendar as the app.
alter table public.profiles
  add column if not exists time_zone text not null default 'UTC';
grant select, insert, update, delete on public.user_achievements to service_role;
