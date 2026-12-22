-- Ticket Trello "sub menu: Retención y recuperación de Owners" (superadmin).
-- Interpretaciones elegidas con el usuario (22/12/2026): cancelar es inmediato (la org
-- vuelve a Trial en el momento), así que se separan por tiempo:
--   downgrade_* = cambio de plan en los últimos 30 días (organization.previous_plan,
--       que escribe changeOrgPlan; inferirlo de subscription no sirve: un checkout
--       abandonado también queda 'cancelled')
--   churned ("Se dio de baja") = volvió a Trial hace más de 30 días y no opera hace 30
--   "Solicitó la cancelación" = no va: es el mismo evento que el downgrade a Trial
--   payment_overdue = MP rechazó un cobro y reintenta (subscription.payment_failed_at,
--       lo escribe el webhook); payment_paused = ya lo pausó (bloqueado por deuda)
--   no_login_30 = ningún owner entra al admin hace 30 días (inactive_30 de Baja
--       utilización ya mira ventas y canjes)
-- Reemplaza a `cancelled`.

alter table public.organization
  add column if not exists previous_plan text,
  add column if not exists plan_changed_at timestamptz;
alter table public.subscription
  add column if not exists payment_failed_at timestamptz;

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
      (select s.status from subscription s
        where s.organization_id = o.id order by s.created_at desc limit 1) as sub_status,
      private.org_activation_steps(o.id) as steps,
      greatest(
        (select max(p.purchase_date) from purchase p
          where p.organization_id = o.id and p.status <> 'cancelled'),
        (select max(r.redemption_date) from redemption r
          where r.organization_id = o.id and r.status <> 'cancelled')) as last_op,
      (select count(*) from purchase p where p.organization_id = o.id and p.status <> 'cancelled'
          and p.purchase_date >= now() - interval '30 days')
      + (select count(*) from redemption r where r.organization_id = o.id and r.status <> 'cancelled'
          and r.redemption_date >= now() - interval '30 days') as ops_30,
      (select count(*) from purchase p where p.organization_id = o.id and p.status <> 'cancelled'
          and p.purchase_date >= now() - interval '60 days' and p.purchase_date < now() - interval '30 days')
      + (select count(*) from redemption r where r.organization_id = o.id and r.status <> 'cancelled'
          and r.redemption_date >= now() - interval '60 days' and r.redemption_date < now() - interval '30 days') as ops_prev_30,
      (select count(*) from beneficiary_organization bo where bo.organization_id = o.id) as beneficiaries,
      exists (select 1 from subscription s where s.organization_id = o.id
                and s.status = 'authorized' and s.payment_failed_at is not null) as payment_failed,
      (select max(u.last_sign_in_at) from app_user au
         join user_role ur on ur.id = au.role_id and ur.name = 'owner'
         join auth.users u on u.id = au.auth_user_id
        where au.organization_id = o.id) as owner_last_login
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
    select o.id, 'growth', g.reason,
           jsonb_build_object('features', g.bars, 'next_plan',
             case o.plan when 'trial' then 'advance' when 'advance' then 'pro' when 'pro' then 'enterprise' end)
      from orgs o cross join lateral private.org_growth_alerts(o.id) g
    union all
    select id, 'low_usage', 'few_beneficiaries', jsonb_build_object('beneficiaries', beneficiaries) from orgs
      where published_at <= now() - interval '15 days' and beneficiaries < 10
    union all
    select o.id, 'low_usage', 'no_notifications', '{}'::jsonb from orgs o
      where o.published_at <= now() - interval '15 days'
        and not exists (select 1 from push_notifications pn where pn.organization_id = o.id and pn.status = 'sent')
    union all
    select o.id, 'low_usage', 'no_points', '{}'::jsonb from orgs o
      where o.published_at <= now() - interval '15 days'
        and not exists (select 1 from purchase p where p.organization_id = o.id
                          and p.status <> 'cancelled' and p.points_earned > 0)
    union all
    select o.id, 'low_usage', 'no_redemptions', '{}'::jsonb from orgs o
      where o.published_at <= now() - interval '15 days'
        and not exists (select 1 from redemption r where r.organization_id = o.id and r.status <> 'cancelled')
    union all
    select id, 'low_usage', 'inactive_15', jsonb_build_object('last_operation', last_op) from orgs
      where last_op < now() - interval '15 days' and last_op >= now() - interval '30 days'
    union all
    select id, 'low_usage', 'inactive_30', jsonb_build_object('last_operation', last_op) from orgs
      where last_op < now() - interval '30 days'
    union all
    select id, 'low_usage', 'operations_drop', jsonb_build_object('current', ops_30, 'previous', ops_prev_30) from orgs
      where ops_prev_30 >= 20 and ops_30 <= ops_prev_30 / 2
    union all
    select id, 'retention', 'payment_paused', '{}'::jsonb from orgs where sub_status = 'paused'
    union all
    select id, 'retention', 'downgrade_' || previous_plan || '_' || plan, '{}'::jsonb from orgs
      where (previous_plan, plan) in (('advance', 'trial'), ('pro', 'advance'), ('pro', 'trial'))
        and plan_changed_at >= now() - interval '30 days'
    union all
    select id, 'retention', 'churned', jsonb_build_object('last_operation', last_op) from orgs
      where plan = 'trial' and previous_plan in ('advance', 'pro')
        and plan_changed_at < now() - interval '30 days'
        and (last_op is null or last_op < now() - interval '30 days')
    union all
    select id, 'retention', 'payment_overdue', '{}'::jsonb from orgs where payment_failed
    union all
    select id, 'retention', 'no_login_30', jsonb_build_object('last_login', owner_last_login) from orgs
      where owner_last_login < now() - interval '30 days'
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

-- Las abiertas de la regla vieja ya no se vuelven a detectar.
update public.opportunity
   set status = 'discarded', updated_at = now()
 where reason = 'cancelled' and status in ('new', 'contacted', 'following');
