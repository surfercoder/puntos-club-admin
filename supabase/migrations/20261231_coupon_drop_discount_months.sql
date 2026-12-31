-- 31/12/2026: el descuento ya no dura N meses, dura hasta ends_on ("Válido hasta")
-- inclusive. ends_on pasa a ser ventana de canje Y fin del descuento.
-- Aplicar DESPUÉS del push: el código viejo todavía hace select de esta columna.
alter table public.coupon drop column if exists discount_months;
