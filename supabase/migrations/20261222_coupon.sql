-- Ticket Trello "crear codigos de descuentos" (22/12/2026). Los crea el superadmin
-- (ej. PUNTOS2027) y el owner lo tipea al pagar Advance/Pro. Decisiones del usuario:
--   * el % se aplica sobre lo que pagaria ese mes (encima del 50% de promo)
--   * dura discount_months desde que MP autoriza; despues el cron sube el monto
--   * 100% = "gratis por N meses": MP no acepta monto 0, se corre el primer cobro
--   * un uso por club (lo chequea create-subscription), sin tope total
--   * starts_on/ends_on = ventana para usarlo, no la duracion del descuento
create table if not exists public.coupon (
  id bigint generated always as identity primary key,
  code text not null unique check (code = upper(code) and code ~ '^[A-Z0-9_-]{3,30}$'),
  percent_off integer not null check (percent_off between 1 and 100),
  discount_months integer not null check (discount_months between 1 and 36),
  plans text[] not null check (plans <@ array['advance','pro'] and cardinality(plans) > 0),
  starts_on date not null,
  ends_on date not null,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

alter table public.coupon enable row level security;

-- Solo el superadmin. El owner nunca lo lee: lo valida la ruta con service role.
drop policy if exists platform_admin_all_coupon on public.coupon;
create policy platform_admin_all_coupon
  on public.coupon for all
  using (private.is_platform_admin()) with check (private.is_platform_admin());

-- restrict: borrar un cupon ya usado romperia el calculo del cron.
alter table public.subscription
  add column if not exists coupon_id bigint references public.coupon(id) on delete restrict,
  add column if not exists coupon_ends_at timestamptz;
