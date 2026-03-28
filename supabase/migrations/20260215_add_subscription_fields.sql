-- Billing/subscription fields for Stripe integration
alter table if exists public.profiles
  add column if not exists stripe_customer_id text,
  add column if not exists stripe_subscription_id text,
  add column if not exists subscription_status text,
  add column if not exists plan_key text,
  add column if not exists current_period_end timestamptz,
  add column if not exists cancel_at_period_end boolean default false,
  add column if not exists billing_email text;

create unique index if not exists profiles_stripe_customer_id_idx
  on public.profiles (stripe_customer_id)
  where stripe_customer_id is not null;

create table if not exists public.subscription_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  stripe_event_id text not null unique,
  event_type text not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.subscription_events enable row level security;

-- Users can read only their own subscription events
do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'subscription_events'
      and policyname = 'subscription_events_select_own'
  ) then
    create policy "subscription_events_select_own"
      on public.subscription_events
      for select
      to authenticated
      using (auth.uid() = user_id);
  end if;
end $$;

-- Writes should come only from service role (webhook backend)
do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'subscription_events'
      and policyname = 'subscription_events_no_client_insert'
  ) then
    create policy "subscription_events_no_client_insert"
      on public.subscription_events
      for insert
      to authenticated
      with check (false);
  end if;
end $$;
