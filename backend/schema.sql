begin;

create table if not exists public.shares (
  id text primary key check (id ~ '^[a-f0-9]{32}$'),
  created_at timestamptz not null,
  expires_at timestamptz,
  has_password boolean not null,
  burn_after_reading boolean not null,
  iv bytea not null,
  salt bytea,
  ciphertext bytea not null
);

create index if not exists shares_expires_at_idx on public.shares (expires_at);
alter table public.shares enable row level security;
revoke all on public.shares from public, anon, authenticated;

create table if not exists public.attachments (
  id text primary key check (id ~ '^[a-f0-9]{32}$'),
  owner_id text not null check (owner_id ~ '^[a-f0-9]{32}$'),
  share_id text references public.shares(id) on delete set null,
  size bigint not null check (size between 16 and 26214400),
  upload_until timestamptz not null,
  cleanup_after timestamptz not null
);

create index if not exists attachments_share_idx on public.attachments (share_id);
create index if not exists attachments_cleanup_idx on public.attachments (cleanup_after) where share_id is null;
alter table public.attachments enable row level security;
revoke all on public.attachments from public, anon, authenticated;

commit;
