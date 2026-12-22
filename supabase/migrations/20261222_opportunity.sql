-- Ticket Trello "Detector de oportunidades" (superadmin).
-- Las oportunidades las detecta detect_opportunities() (se llama al abrir el
-- detector) y quedan guardadas para poder seguirlas: estado, responsable,
-- último contacto, próximo seguimiento y observaciones.

create table if not exists public.opportunity (
  id bigint generated always as identity primary key,
  organization_id bigint not null references public.organization(id) on delete cascade,
  category text not null check (category in ('activation', 'growth', 'low_usage', 'retention')),
  reason text not null,
  -- Foto del dato que disparó la alerta (ventas, tope, fecha de vencimiento...).
  detail jsonb not null default '{}'::jsonb,
  status text not null default 'new'
    check (status in ('new', 'contacted', 'following', 'resolved', 'discarded')),
  -- ponytail: texto libre; los socios no son app_user. FK si algún día lo son.
  assigned_to text check (length(assigned_to) <= 120),
  last_contact_at date,
  next_follow_up_at date,
  notes text check (length(notes) <= 4000),
  detected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists opportunity_category_idx on public.opportunity (category, detected_at desc);
-- Una sola abierta por club y motivo.
create unique index if not exists opportunity_open_uniq on public.opportunity (organization_id, reason)
  where status in ('new', 'contacted', 'following');

alter table public.opportunity enable row level security;

drop policy if exists platform_admin_all_opportunity on public.opportunity;
create policy platform_admin_all_opportunity
  on public.opportunity for all
  using (private.is_platform_admin()) with check (private.is_platform_admin());

-- Reglas de detección (el ticket no las daba; se excluyen los clubes ocultos
-- por el superadmin, que hoy son todos de prueba):
--   activation: no_publication  = sin publicar a los 3 días del alta
--               no_first_sale   = publicado hace 7 días o más y sin ventas
--   growth:     near_plan_limit = alguna cuota con should_warn y tope mayor a 1
--               trial_with_sales = trial con ventas en los últimos 7 días
--   low_usage:  inactive        = vendió alguna vez, pero no en 30 días
--   retention:  payment_paused  = última suscripción paused (deuda)
--               cancelled       = última suscripción cancelled y plan trial (baja)
--               promo_ending    = el 50% OFF vence en los próximos 30 días
-- Una descartada o resuelta no se vuelve a crear hasta 30 días después de
-- cerrarla: si no, descartar no serviría de nada.
create or replace function public.detect_opportunities()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_inserted integer;
begin
  if not private.is_platform_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  with orgs as (
    select o.*,
      (select max(p.purchase_date) from purchase p
        where p.organization_id = o.id and p.status <> 'cancelled') as last_sale,
      (select count(*) from purchase p
        where p.organization_id = o.id and p.status <> 'cancelled'
          and p.purchase_date >= now() - interval '7 days') as sales_7d,
      (select s.status from subscription s
        where s.organization_id = o.id order by s.created_at desc limit 1) as sub_status
    from organization o
    where not o.hidden_by_admin
  ),
  found(organization_id, category, reason, detail) as (
    select id, 'activation', 'no_publication', '{}'::jsonb from orgs
      where published_at is null and creation_date <= current_date - 3
    union all
    select id, 'activation', 'no_first_sale', '{}'::jsonb from orgs
      where published_at <= now() - interval '7 days' and last_sale is null
    union all
    select o.id, 'growth', 'near_plan_limit', jsonb_build_object('features', w.features)
      from orgs o
      cross join lateral (
        select jsonb_agg(jsonb_build_object('feature', f->>'feature',
                 'usage', (f->>'current_usage')::int, 'limit', (f->>'limit_value')::int)) as features
          from jsonb_array_elements(get_organization_usage_summary(o.id)->'features') f
         where (f->>'should_warn')::boolean
           -- Un tope de 1 lo "usa" cualquier trial con su sucursal de alta: no es señal.
           and (f->>'limit_value')::int > 1
      ) w
      where w.features is not null
    union all
    select id, 'growth', 'trial_with_sales', jsonb_build_object('sales', sales_7d) from orgs
      where plan = 'trial' and sales_7d > 0
    union all
    select id, 'low_usage', 'inactive', jsonb_build_object('last_sale', last_sale) from orgs
      where last_sale < now() - interval '30 days'
    union all
    select id, 'retention', 'payment_paused', '{}'::jsonb from orgs where sub_status = 'paused'
    union all
    select id, 'retention', 'cancelled', '{}'::jsonb from orgs
      where sub_status = 'cancelled' and plan = 'trial'
    union all
    select id, 'retention', 'promo_ending', jsonb_build_object('ends_at', promo_ends_at) from orgs
      where plan <> 'trial' and promo_ends_at between now() and now() + interval '30 days'
  )
  insert into opportunity (organization_id, category, reason, detail)
  select f.organization_id, f.category, f.reason, f.detail
    from found f
   where not exists (
     select 1 from opportunity op
      where op.organization_id = f.organization_id and op.reason = f.reason
        and (op.status in ('new', 'contacted', 'following') or op.updated_at > now() - interval '30 days')
   )
  on conflict do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

revoke all on function public.detect_opportunities() from public, anon;
grant execute on function public.detect_opportunities() to authenticated;
