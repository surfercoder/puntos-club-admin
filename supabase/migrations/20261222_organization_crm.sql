-- Ticket Trello "ficha de owner" (superadmin): datos internos del club que no
-- tienen dónde vivir. Tabla aparte y no columnas de organization porque
-- organization la leen los beneficiarios y los owners (RLS): las observaciones
-- internas y el responsable comercial no pueden salir de la plataforma.
create table if not exists public.organization_crm (
  organization_id bigint primary key references public.organization(id) on delete cascade,
  -- ponytail: texto libre como opportunity.assigned_to; los socios no son app_user.
  account_manager text check (length(account_manager) <= 120),
  internal_notes text check (length(internal_notes) <= 4000),
  updated_at timestamptz not null default now()
);

alter table public.organization_crm enable row level security;

drop policy if exists platform_admin_all_organization_crm on public.organization_crm;
create policy platform_admin_all_organization_crm
  on public.organization_crm for all
  using (private.is_platform_admin()) with check (private.is_platform_admin());
