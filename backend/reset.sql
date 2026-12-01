begin;

-- Las versiones anteriores usaban un sobre único; los datos de prueba se reinician.
drop table if exists public.shares;
create table public.shares (
  id text primary key check (id ~ '^[a-f0-9]{32}$'),
  created_at timestamptz not null,
  expires_at timestamptz,
  has_password boolean not null,
  burn_after_reading boolean not null,
  iv bytea not null,
  salt bytea,
  ciphertext bytea not null
);

create index shares_expires_at_idx on public.shares (expires_at);
alter table public.shares enable row level security;
revoke all on public.shares from public, anon, authenticated;

commit;
