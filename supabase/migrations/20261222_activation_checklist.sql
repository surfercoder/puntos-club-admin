-- Ticket Trello "sub menú: Activación" (superadmin).
-- Los 4 pasos para arrancar un club y las 7 alertas de activación. Reemplaza
-- las reglas de activación de 20261222_opportunity.sql (no_publication sale:
-- la cubren los pasos y ready_not_published).

-- Pasos de activación de un club. Sumar uno = tocar también ACTIVATION_STEPS
-- (components/dashboard/opportunity/activation-pending.tsx) con la misma clave.
create or replace function private.org_activation_steps(p_org bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'rewards', exists (select 1 from public.product p where p.organization_id = p_org),
    'mother_rule', exists (
      select 1 from public.points_rule r
      where r.organization_id = p_org and r.is_default and r.is_active
    ),
    'branch', exists (select 1 from public.branch b where b.organization_id = p_org and b.active),
    'cashier', exists (
      select 1 from public.app_user u join public.user_role ur on ur.id = u.role_id
      where u.organization_id = p_org and ur.name = 'cashier' and u.active
    )
  );
$$;

revoke all on function private.org_activation_steps(bigint) from public, anon;

-- Panel "Owners pendientes de activación": clubes con algún paso sin hacer.
create or replace function public.activation_pending()
returns table (
  organization_id bigint,
  name text,
  plan text,
  logo_url text,
  creation_date date,
  steps jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  return query
    select o.id, o.name::text, o.plan::text, o.logo_url::text, o.creation_date::date, s.steps
      from public.organization o
      cross join lateral (select private.org_activation_steps(o.id) as steps) s
     where not o.hidden_by_admin
       and exists (select 1 from jsonb_each(s.steps) e where e.value = 'false'::jsonb)
     order by o.creation_date desc, o.id desc;
end;
$$;

revoke all on function public.activation_pending() from public, anon;
grant execute on function public.activation_pending() to authenticated;

-- Reglas de detección. Activación (las 7 del ticket):
--   no_rewards / no_mother_rule / no_branch / no_cashier = falta ese paso
--     a los 3 días del alta (antes es ruido: el owner recién está armando)
--   ready_not_published = cumple los requisitos de publicación, a 3 días del alta
--   no_first_sale       = publicado hace 7 días o más y nunca asignó puntos
--   no_beneficiaries    = publicado hace 7 días o más y sin socios
-- El resto, igual que 20261222_opportunity.sql.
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
        where s.organization_id = o.id order by s.created_at desc limit 1) as sub_status,
      private.org_activation_steps(o.id) as steps
    from organization o
    where not o.hidden_by_admin
  ),
  found(organization_id, category, reason, detail) as (
    select o.id, 'activation', 'no_' || st.key, '{}'::jsonb
      from orgs o cross join lateral jsonb_each(o.steps) st
      where st.value = 'false'::jsonb and o.creation_date <= current_date - 3
    union all
    select id, 'activation', 'ready_not_published', '{}'::jsonb from orgs
      where published_at is null and creation_date <= current_date - 3
        and private.org_publish_complete(id)
    union all
    select id, 'activation', 'no_first_sale', '{}'::jsonb from orgs
      where published_at <= now() - interval '7 days' and last_sale is null
    union all
    select o.id, 'activation', 'no_beneficiaries', '{}'::jsonb from orgs o
      where o.published_at <= now() - interval '7 days'
        and not exists (select 1 from beneficiary_organization bo where bo.organization_id = o.id)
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

-- Una abierta de la regla vieja ya no tiene texto ni se vuelve a detectar.
update public.opportunity
   set status = 'discarded', updated_at = now()
 where reason = 'no_publication' and status in ('new', 'contacted', 'following');
