-- StokPilot — Row Level Security (jalankan di Supabase setelah 0001_schema.sql)
-- Semua akses klien dibatasi ke pemilik data; service role (server) tetap melewati RLS,
-- tetapi setiap query aplikasi juga difilter owner_id secara eksplisit.

alter table profiles enable row level security;
alter table products enable row level security;
alter table sales enable row level security;
alter table agent_runs enable row level security;
alter table agent_steps enable row level security;
alter table purchase_orders enable row level security;
alter table purchase_order_items enable row level security;
alter table po_dispatches enable row level security;
alter table audit_logs enable row level security;
alter table suppliers enable row level security;
alter table supplier_offers enable row level security;

-- profiles: id = auth.uid()
drop policy if exists profiles_self on profiles;
create policy profiles_self on profiles
  for all using (id = auth.uid()) with check (id = auth.uid());

-- Tabel ber-owner_id langsung
drop policy if exists products_owner on products;
create policy products_owner on products
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists sales_owner on sales;
create policy sales_owner on sales
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists agent_runs_owner on agent_runs;
create policy agent_runs_owner on agent_runs
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists purchase_orders_owner on purchase_orders;
create policy purchase_orders_owner on purchase_orders
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- audit_logs: hanya SELECT + INSERT (append-only)
drop policy if exists audit_logs_select on audit_logs;
create policy audit_logs_select on audit_logs
  for select using (owner_id = auth.uid());
drop policy if exists audit_logs_insert on audit_logs;
create policy audit_logs_insert on audit_logs
  for insert with check (owner_id = auth.uid());

-- agent_steps: kepemilikan lewat agent_runs
drop policy if exists agent_steps_owner on agent_steps;
create policy agent_steps_owner on agent_steps
  for all using (exists (select 1 from agent_runs r where r.id = agent_steps.run_id and r.owner_id = auth.uid()))
  with check (exists (select 1 from agent_runs r where r.id = agent_steps.run_id and r.owner_id = auth.uid()));

-- purchase_order_items: kepemilikan lewat purchase_orders
drop policy if exists purchase_order_items_owner on purchase_order_items;
create policy purchase_order_items_owner on purchase_order_items
  for all using (exists (select 1 from purchase_orders po where po.id = purchase_order_items.po_id and po.owner_id = auth.uid()))
  with check (exists (select 1 from purchase_orders po where po.id = purchase_order_items.po_id and po.owner_id = auth.uid()));

-- po_dispatches: kepemilikan lewat purchase_orders
drop policy if exists po_dispatches_owner on po_dispatches;
create policy po_dispatches_owner on po_dispatches
  for all using (exists (select 1 from purchase_orders po where po.id = po_dispatches.po_id and po.owner_id = auth.uid()))
  with check (exists (select 1 from purchase_orders po where po.id = po_dispatches.po_id and po.owner_id = auth.uid()));

-- suppliers & supplier_offers: pemilik data langsung
drop policy if exists suppliers_owner on suppliers;
create policy suppliers_owner on suppliers
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists supplier_offers_owner on supplier_offers;
create policy supplier_offers_owner on supplier_offers
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
