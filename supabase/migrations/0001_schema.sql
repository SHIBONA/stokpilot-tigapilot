-- StokPilot — skema inti (PostgreSQL / Supabase)
-- 10 tabel ber-owner_id; UUID dibuat aplikasi (crypto.randomUUID) agar kompatibel PGlite & Supabase.

create table if not exists profiles (
  id uuid primary key,
  name text not null,
  store_name text not null,
  email text,
  created_at timestamptz not null default now()
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id) on delete cascade,
  sku text not null,
  name text not null,
  category text not null,
  pack_size integer not null check (pack_size > 0),
  on_hand integer not null default 0 check (on_hand >= 0),
  on_order integer not null default 0 check (on_order >= 0),
  unit_cost_idr integer not null default 0 check (unit_cost_idr >= 0),
  lead_time_days integer not null default 2 check (lead_time_days between 1 and 14),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (owner_id, sku)
);
-- Estimasi penjualan harian (opsional) untuk toko baru yang belum punya riwayat penjualan.
alter table products add column if not exists daily_sales_estimate numeric(10,2);

create table if not exists sales (
  id bigserial primary key,
  owner_id uuid not null references profiles(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  sold_at date not null,
  qty integer not null check (qty > 0),
  unit_price_idr integer not null check (unit_price_idr > 0)
);
create index if not exists sales_owner_date_idx on sales (owner_id, sold_at);
create index if not exists sales_product_date_idx on sales (product_id, sold_at);

create table if not exists agent_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id) on delete cascade,
  instruction text not null,
  budget_idr integer not null check (budget_idr between 100000 and 10000000),
  status text not null default 'PLANNING'
    check (status in ('PLANNING','RUNNING','WAITING_APPROVAL','APPROVED','REJECTED','EXECUTING','COMPLETED','FAILED')),
  plan jsonb,
  summary text,
  provider text,
  steps_count integer not null default 0,
  tokens_in integer not null default 0,
  tokens_out integer not null default 0,
  state jsonb not null default '{}'::jsonb,
  lock_until timestamptz,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists agent_runs_owner_created_idx on agent_runs (owner_id, created_at desc);

create table if not exists agent_steps (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references agent_runs(id) on delete cascade,
  idx integer not null,
  type text not null
    check (type in ('PLAN','TOOL_CALL','TOOL_RESULT','APPROVAL_REQUEST','APPROVAL_DECISION','ERROR')),
  tool_name text,
  args jsonb,
  result jsonb,
  duration_ms integer,
  created_at timestamptz not null default now(),
  unique (run_id, idx)
);
create index if not exists agent_steps_run_idx on agent_steps (run_id, idx);

create table if not exists purchase_orders (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references agent_runs(id) on delete cascade,
  owner_id uuid not null references profiles(id) on delete cascade,
  supplier_id text not null,
  supplier_name text not null,
  status text not null default 'DRAFT'
    check (status in ('DRAFT','APPROVED','SENT','REJECTED','FAILED')),
  total_idr integer not null default 0 check (total_idr >= 0),
  approval_token text not null,
  external_confirmation text,
  email_message_id text,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  sent_at timestamptz
);
create index if not exists purchase_orders_run_idx on purchase_orders (run_id);
create index if not exists purchase_orders_owner_idx on purchase_orders (owner_id);

create table if not exists purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references purchase_orders(id) on delete cascade,
  product_id uuid references products(id) on delete set null,
  sku text not null,
  name text not null,
  qty integer not null check (qty > 0),
  unit_price_idr integer not null check (unit_price_idr > 0),
  subtotal_idr integer not null check (subtotal_idr = qty * unit_price_idr),
  rationale text not null default ''
);
create index if not exists purchase_order_items_po_idx on purchase_order_items (po_id);

-- Idempotensi dispatch: satu PO hanya pernah dikirim sekali.
create table if not exists po_dispatches (
  po_id uuid primary key references purchase_orders(id) on delete cascade,
  run_id uuid not null references agent_runs(id) on delete cascade,
  confirmation_no text not null,
  email_message_id text,
  dispatched_at timestamptz not null default now()
);

create table if not exists audit_logs (
  id bigserial primary key,
  owner_id uuid not null references profiles(id) on delete cascade,
  run_id uuid references agent_runs(id) on delete cascade,
  actor text not null check (actor in ('AGENT','HUMAN','SYSTEM')),
  action text not null,
  entity text,
  entity_id text,
  detail jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_run_idx on audit_logs (run_id, created_at);
create index if not exists audit_logs_owner_idx on audit_logs (owner_id, created_at desc);

-- Pemasok tambahan milik pemilik toko (ditambah manual lewat halaman Pemasok).
-- Katalog bawaan (Supplier Hub) tetap dipakai; baris di sini digabung ke katalog agen.
create table if not exists suppliers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id) on delete cascade,
  code text not null,
  name text not null,
  phone text,
  city text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (owner_id, code)
);

create table if not exists supplier_offers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id) on delete cascade,
  supplier_id uuid not null references suppliers(id) on delete cascade,
  sku text not null,
  unit_price_idr integer not null check (unit_price_idr > 0),
  moq integer not null default 1 check (moq > 0),
  lead_time_days integer not null default 2 check (lead_time_days between 1 and 14),
  stock_available integer not null default 0 check (stock_available >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (owner_id, supplier_id, sku)
);
create index if not exists supplier_offers_owner_idx on supplier_offers (owner_id);
create index if not exists supplier_offers_supplier_idx on supplier_offers (supplier_id);

-- audit_logs append-only: tolak UPDATE/DELETE bahkan dari service role.
-- Pengecualian sempit: UPDATE yang hanya melepas run_id (FK) agar run boleh dihapus
-- saat reset seed; isi audit (actor/action/entity/detail/created_at) tidak boleh berubah.
create or replace function forbid_audit_mutation() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE'
     and old.run_id is not null
     and new.run_id is null
     and (old.owner_id, old.actor, old.action, old.entity, old.entity_id, old.detail, old.created_at)
         is not distinct from
         (new.owner_id, new.actor, new.action, new.entity, new.entity_id, new.detail, new.created_at)
  then
    return new;
  end if;
  raise exception 'audit_logs bersifat append-only';
end;
$$;

drop trigger if exists audit_logs_append_only on audit_logs;
create trigger audit_logs_append_only
  before update or delete on audit_logs
  for each row execute function forbid_audit_mutation();
