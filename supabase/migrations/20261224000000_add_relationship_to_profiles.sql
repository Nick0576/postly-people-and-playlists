-- Relationship status: "single" or "relationship" with a linked partner account.
alter table public.profiles
  add column if not exists relationship_status text not null default 'single',
  add column if not exists partner_id uuid references public.profiles (id) on delete set null;

alter table public.profiles
  drop constraint if exists profiles_relationship_status_check;

alter table public.profiles
  add constraint profiles_relationship_status_check
  check (relationship_status in ('single', 'relationship'));
