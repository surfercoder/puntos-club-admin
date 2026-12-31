-- Ticket Trello "eliminar la restricción de creación de cajero para publicar".
-- El cajero deja de ser un paso de activación: el owner puede vender desde el admin
-- y publicar nunca lo pidió (private.org_publish_requirements). Quedan 3 pasos.
-- Sumar uno = tocar también ACTIVATION_STEPS (components/dashboard/opportunity/activation-pending.tsx).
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
    'branch', exists (select 1 from public.branch b where b.organization_id = p_org and b.active)
  );
$$;

-- Las alertas no_cashier abiertas ya no se vuelven a detectar.
update public.opportunity
   set status = 'discarded', updated_at = now()
 where reason = 'no_cashier' and status in ('new', 'contacted', 'following');
