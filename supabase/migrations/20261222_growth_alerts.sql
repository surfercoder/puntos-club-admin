-- Ticket Trello "sub menu: Crecimiento y venta" (superadmin).
-- Las 6 alertas del ticket reemplazan a near_plan_limit y trial_with_sales
-- (20261222_opportunity.sql), que eran reglas elegidas sin ticket.
--   notifications_80 / notifications_exhausted = saldo de notificaciones al 80% / agotado
--   beneficiaries_80 / beneficiaries_max       = tope de beneficiarios al 80% / alcanzado
--   branches_near / cashiers_near              = sucursales / cajeros al 80% del tope
-- "80%" = should_warn de get_organization_usage_summary (warning_threshold, hoy 0.8).
-- Sucursales y cajeros con tope 1 (Trial) no cuentan: cualquier trial con su
-- sucursal de alta estaría siempre "al límite".
-- detail.features = foto de las barras de la tarjeta (beneficiarios y
-- notificaciones siempre que tengan tope, más la cuota que disparó la alerta).

create or replace function private.org_growth_alerts(p_org bigint)
returns table (reason text, bars jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  with f as (
    select e->>'feature' as feature, (e->>'current_usage')::int as usage, (e->>'limit_value')::int as lim,
           (e->>'should_warn')::boolean as warn, (e->>'is_at_limit')::boolean as at_limit
      from jsonb_array_elements(public.get_organization_usage_summary(p_org)->'features') e
     where e->>'feature' in ('beneficiaries', 'push_notifications_monthly', 'branches', 'cashiers')
  ),
  bars as (
    select jsonb_agg(jsonb_build_object('feature', feature, 'usage', usage, 'limit', lim)
             order by array_position(array['beneficiaries', 'push_notifications_monthly', 'branches', 'cashiers'], feature)) as bars
      from f
     where lim > 0 and (feature in ('beneficiaries', 'push_notifications_monthly') or warn)
  )
  select case feature
           when 'push_notifications_monthly' then case when at_limit then 'notifications_exhausted' else 'notifications_80' end
           when 'beneficiaries' then case when at_limit then 'beneficiaries_max' else 'beneficiaries_80' end
           else feature || '_near'
         end,
         (select bars from bars)
    from f
   where warn and (feature in ('beneficiaries', 'push_notifications_monthly') or lim > 1);
$$;

revoke all on function private.org_growth_alerts(bigint) from public, anon;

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
    select o.id, 'growth', g.reason,
           jsonb_build_object('features', g.bars, 'next_plan',
             case o.plan when 'trial' then 'advance' when 'advance' then 'pro' when 'pro' then 'enterprise' end)
      from orgs o cross join lateral private.org_growth_alerts(o.id) g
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


-- Las abiertas de las reglas viejas ya no se vuelven a detectar.
update public.opportunity
   set status = 'discarded', updated_at = now()
 where reason in ('near_plan_limit', 'trial_with_sales') and status in ('new', 'contacted', 'following');
