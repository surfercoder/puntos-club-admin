-- Ticket Trello "Indicadores generales de crecimiento" (superadmin).
-- Una sola RPC para los 8 indicadores: "beneficiarios activos" es un COUNT
-- DISTINCT que PostgREST no sabe hacer, y traer las filas se trunca a 1000.
-- p_from / p_to son días calendario de Argentina, los dos inclusive.
CREATE OR REPLACE FUNCTION public.platform_growth_metrics(p_from date, p_to date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
STABLE
AS $$
DECLARE
  v_from timestamptz := p_from::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires';
  v_to   timestamptz := (p_to + 1)::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires';
BEGIN
  IF NOT private.is_platform_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'beneficiaries_total',
      (SELECT count(*) FROM beneficiary WHERE created_at < v_to),
    'beneficiaries_new',
      (SELECT count(*) FROM beneficiary WHERE created_at >= v_from AND created_at < v_to),
    'beneficiaries_active',
      (SELECT count(DISTINCT beneficiary_id) FROM (
         SELECT beneficiary_id FROM purchase
          WHERE status <> 'cancelled' AND purchase_date >= v_from AND purchase_date < v_to
         UNION ALL
         SELECT beneficiary_id FROM redemption
          WHERE status <> 'cancelled' AND redemption_date >= v_from AND redemption_date < v_to
       ) t),
    'purchases',
      (SELECT count(*) FROM purchase
        WHERE status <> 'cancelled' AND purchase_date >= v_from AND purchase_date < v_to),
    'redemptions',
      (SELECT count(*) FROM redemption
        WHERE status = 'delivered' AND delivered_at >= v_from AND delivered_at < v_to),
    -- subscription no guarda la fecha de baja: updated_at de una cancelada es
    -- cuándo se canceló (después de eso nadie la vuelve a tocar).
    'mrr',
      (SELECT coalesce(sum(amount), 0) FROM subscription
        WHERE created_at < v_to
          AND (status = 'authorized' OR (status = 'cancelled' AND updated_at >= v_to))),
    'subscriptions_new',
      (SELECT count(*) FROM subscription
        WHERE status <> 'pending' AND created_at >= v_from AND created_at < v_to),
    'subscriptions_cancelled',
      (SELECT count(*) FROM subscription
        WHERE status = 'cancelled' AND updated_at >= v_from AND updated_at < v_to)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.platform_growth_metrics(date, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.platform_growth_metrics(date, date) TO authenticated;
