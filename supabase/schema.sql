-- BetterMe database setup.
-- Paste all of this into Supabase → SQL Editor → New query, then click Run. Safe to run more than once.
-- Row Level Security makes sure each person can only see and change their own rows.

create table if not exists public.habits (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 50),
  target int not null check (target between 1 and 7),
  created_at timestamptz not null default now()
);
create index if not exists habits_user_id on public.habits (user_id);

create table if not exists public.habit_days (
  habit_id bigint not null references public.habits on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  primary key (habit_id, day)
);
create index if not exists habit_days_user_id on public.habit_days (user_id);

create table if not exists public.goals (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  category text not null check (category in ('Health', 'Career', 'Learning', 'Finance', 'Personal')),
  deadline date not null,
  progress int not null default 0 check (progress between 0 and 100),
  created_at timestamptz not null default now()
);
create index if not exists goals_user_id on public.goals (user_id);

create table if not exists public.settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  theme text not null default 'light' check (theme in ('light', 'dark'))
);

alter table public.habits enable row level security;
alter table public.habit_days enable row level security;
alter table public.goals enable row level security;
alter table public.settings enable row level security;

-- Logged-out visitors get nothing; logged-in users get only what the policies below allow.
revoke all on public.habits, public.habit_days, public.goals, public.settings from anon;
grant select, insert, update, delete on public.habits, public.habit_days, public.goals, public.settings to authenticated;

drop policy if exists "own habits" on public.habits;
create policy "own habits" on public.habits for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "own habit days" on public.habit_days;
create policy "own habit days" on public.habit_days for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.habits h where h.id = habit_id and h.user_id = (select auth.uid())));

drop policy if exists "own goals" on public.goals;
create policy "own goals" on public.goals for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "own settings" on public.settings;
create policy "own settings" on public.settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
