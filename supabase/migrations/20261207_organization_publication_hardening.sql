-- Dos ajustes sobre 20261207_organization_publication.sql (review de CodeRabbit).
--
-- 1. El guard de publicar validaba logo y descripción de la fila guardada. Un
--    UPDATE que publica y a la vez cambia esos campos se juzgaba con los valores
--    viejos. Ahora los requisitos de la propia org salen de NEW.
-- 2. Carrera: dos canjes simultáneos que agotan cada uno el último stock de un
--    premio distinto no veían el cambio del otro y el club quedaba publicado sin
--    premio. Ahora el chequeo toma la fila de la org con FOR UPDATE (aunque no
--    esté publicada, para que tampoco se cuele una publicación en el medio) y
--    re-lee con un snapshot nuevo.

create or replace function private.org_publish_requirements_for(
  p_org bigint, p_logo_url text, p_description text
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'logo', coalesce(btrim(p_logo_url), '') <> '',
    'description', coalesce(btrim(p_description), '') <> '',
    'branch', exists (
      select 1 from public.branch b
      where b.organization_id = p_org and b.active and b.address_id is not null
    ),
    -- ponytail: una campaña que vence por fecha no dispara nada; el club se
    -- despublica en el próximo cambio. La regla madre no vence.
    'points', exists (
      select 1 from public.points_rule r
      where r.organization_id = p_org and r.is_active
        and (r.is_default or r.end_date is null or r.end_date >= current_date)
    ),
    'reward', exists (
      select 1 from public.product p
      where p.organization_id = p_org and p.stock > 0
    )
  );
$$;

create or replace function private.org_publish_requirements(p_org bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.org_publish_requirements_for(o.id, o.logo_url, o.description)
  from public.organization o
  where o.id = p_org;
$$;

create or replace function private.guard_organization_publication()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ok boolean;
begin
  if tg_op = 'INSERT' then
    new.published_at := null;
    new.auto_unpublished_at := null;
  elsif new.published_at is not null and old.published_at is null then
    select coalesce(bool_and(value = 'true'::jsonb), false) into v_ok
    from jsonb_each(private.org_publish_requirements_for(new.id, new.logo_url, new.description));
    if not v_ok then
      raise exception 'PUBLISH_REQUIREMENTS_NOT_MET' using errcode = 'P0001';
    end if;
    new.published_at := now();
    new.auto_unpublished_at := null;
  elsif new.published_at is not null then
    new.published_at := old.published_at;
  end if;
  return new;
end;
$$;

create or replace function private.enforce_org_publication(p_org bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_published timestamptz;
  v_missing text;
begin
  if p_org is null then
    return;
  end if;

  -- El lock dura hasta el fin de la transacción: el canje concurrente espera
  -- acá y, al seguir, los SELECT de abajo ya ven lo que commiteó el otro.
  select published_at into v_published
  from public.organization where id = p_org
  for update;

  if v_published is null or private.org_publish_complete(p_org) then
    return;
  end if;

  update public.organization
  set published_at = null, auto_unpublished_at = now()
  where id = p_org;

  select string_agg(
    case key
      when 'logo' then 'logo del negocio'
      when 'description' then 'descripción del negocio'
      when 'branch' then 'sucursal activa'
      when 'points' then 'asignación de puntos'
      when 'reward' then 'premio disponible'
      else key
    end, ', ')
  into v_missing
  from jsonb_each(private.org_publish_requirements(p_org))
  where value <> 'true'::jsonb;

  insert into public.platform_message (organization_id, sender_id, from_platform, body)
  values (
    p_org, null, true,
    '⚠️ Tu club ha sido despublicado. Tu club dejó de cumplir uno o más requisitos mínimos de publicación ('
      || coalesce(v_missing, '-')
      || '). Completá los requisitos pendientes para que vuelva a estar visible en la app de Beneficiarios.'
  );
end;
$$;
