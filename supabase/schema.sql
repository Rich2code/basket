-- Basket collaborative lists (invite code based, no login required)

create table if not exists public.basket_lists (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null default 'Shopping list',
  created_at timestamptz not null default now(),
  host_name text,
  host_client_id text
);

create table if not exists public.basket_members (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.basket_lists(id) on delete cascade,
  client_id text not null,
  name text not null,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  unique (list_id, client_id)
);

create table if not exists public.basket_items (
  id text primary key,
  list_id uuid not null references public.basket_lists(id) on delete cascade,
  text text not null,
  done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text,
  created_by_name text
);

create index if not exists basket_items_list_id_idx on public.basket_items(list_id);
create index if not exists basket_lists_code_idx on public.basket_lists(code);

alter table public.basket_lists enable row level security;
alter table public.basket_members enable row level security;
alter table public.basket_items enable row level security;

-- Invite code is the secret; anyone with the code/link can read & write.
drop policy if exists basket_lists_select on public.basket_lists;
drop policy if exists basket_lists_insert on public.basket_lists;
drop policy if exists basket_lists_update on public.basket_lists;
create policy basket_lists_select on public.basket_lists for select using (true);
create policy basket_lists_insert on public.basket_lists for insert with check (true);
create policy basket_lists_update on public.basket_lists for update using (true);

drop policy if exists basket_members_all on public.basket_members;
create policy basket_members_all on public.basket_members for all using (true) with check (true);

drop policy if exists basket_items_all on public.basket_items;
create policy basket_items_all on public.basket_items for all using (true) with check (true);

-- Realtime
alter publication supabase_realtime add table public.basket_items;
alter publication supabase_realtime add table public.basket_members;
