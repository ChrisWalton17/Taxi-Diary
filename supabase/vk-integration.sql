-- Taxi Diary VK integration. Run in Supabase SQL Editor.
alter table public.profiles
  add column if not exists vk_user_id text,
  add column if not exists vk_notifications boolean not null default false,
  add column if not exists vk_linked_at timestamptz;

create unique index if not exists profiles_vk_user_id_unique
  on public.profiles(vk_user_id) where vk_user_id is not null;

create table if not exists public.vk_link_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists vk_link_codes_user_id_created_at_idx
  on public.vk_link_codes(user_id, created_at desc);

alter table public.vk_link_codes enable row level security;
-- Link codes are accessed only by Vercel API routes using the service-role key.
revoke all on public.vk_link_codes from anon, authenticated;
grant all on public.vk_link_codes to service_role;
