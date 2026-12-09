-- Taxi Diary 1.1 beta migration
-- Run once in Supabase SQL Editor. Safe to rerun.
alter table public.shifts
  add column if not exists weather text
  check (weather is null or weather in ('Сухое','Снег','Дождь','Ливень','Гололёд','Туман'));

alter table public.shifts
  add column if not exists rating smallint
  check (rating is null or rating between 1 and 5);

alter table public.profiles
  add column if not exists display_name text;
