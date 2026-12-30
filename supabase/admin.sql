-- BetterMe ADMIN dashboard setup.
-- Run this AFTER schema.sql. Paste it all into Supabase → SQL Editor → New query → Run. Safe to run again.
-- It lets ONE owner (you) read every user's data. Everyone else still sees only their own.

-- 1. Who is the owner. You add your own user id into this table once (see instructions).
create table if not exists public.admins (
  user_id uuid primary key references auth.users on delete cascade
);
alter table public.admins enable row level security;

-- Fast, safe check "is the person asking an owner?". security definer = it can read the
-- admins table without tripping the security rules, which avoids an infinite loop.
create or replace function public.is_admin() returns boolean
  language sql security definer stable set search_path = public as
  $$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;
grant execute on function public.is_admin() to authenticated;

grant select on public.admins to authenticated;
drop policy if exists "owners read admins" on public.admins;
create policy "owners read admins" on public.admins for select to authenticated
  using (public.is_admin());
-- No insert/update/delete policy on purpose: nobody can make themselves an owner from the app.

-- 2. Profiles: one row per user (their email + signup date), created automatically at signup.
create table if not exists public.profiles (
  user_id uuid primary key references auth.users on delete cascade,
  email text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
grant select on public.profiles to authenticated;
drop policy if exists "own or owner profile" on public.profiles;
create policy "own or owner profile" on public.profiles for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create or replace function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, email) values (new.id, new.email)
    on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Fill in profiles for anyone who already signed up before today.
insert into public.profiles (user_id, email)
  select id, email from auth.users on conflict (user_id) do nothing;

-- 3. Login events: one row each time someone logs in, so the dashboard can show who logged in.
create table if not exists public.login_events (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists login_events_user on public.login_events (user_id);
alter table public.login_events enable row level security;
grant select, insert on public.login_events to authenticated;
drop policy if exists "record own login" on public.login_events;
create policy "record own login" on public.login_events for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "own or owner logins" on public.login_events;
create policy "own or owner logins" on public.login_events for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- 4. Let the owner READ (not change) everyone's habits, goals and ticked days.
drop policy if exists "owner reads habits" on public.habits;
create policy "owner reads habits" on public.habits for select to authenticated using (public.is_admin());
drop policy if exists "owner reads goals" on public.goals;
create policy "owner reads goals" on public.goals for select to authenticated using (public.is_admin());
drop policy if exists "owner reads habit_days" on public.habit_days;
create policy "owner reads habit_days" on public.habit_days for select to authenticated using (public.is_admin());

-- =====================================================================
--  ⬇  THE ONLY LINE YOU CHANGE  ⬇
--  Put YOUR app login email between the quotes below, then press Run.
--  (This makes that account the owner who can see the dashboard.)
insert into public.admins (user_id)
select id from auth.users
where email = 'CHANGE-THIS-TO-YOUR-EMAIL'
on conflict do nothing;
-- =====================================================================
