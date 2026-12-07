-- Ticket "clubes pendientes de publicación" (07/12/2026).
-- Un club aparece en la app del beneficiario (Explorar, QR, links) solo si está
-- publicado. Se publica a mano cuando cumple los requisitos mínimos y se
-- despublica solo, sin gracia, apenas deja de cumplir alguno. Los socios que ya
-- tiene lo siguen viendo y operando igual: la despublicación no es una
-- suspensión. La caja sigue pudiendo dar de alta socios (decisión del 07/12).
--
-- Va ANTES del push del admin: la tarjeta del sidebar llama a
-- organization_publication_status.

alter table public.organization
  add column if not exists published_at timestamptz,
  add column if not exists auto_unpublished_at timestamptz;

comment on column public.organization.published_at is
  'Cuándo el owner publicó el club. NULL = sin publicar: no aparece a quien no es socio.';
comment on column public.organization.auto_unpublished_at is
  'Cuándo el sistema lo despublicó por dejar de cumplir un requisito. Se limpia al volver a publicar.';

-- Los avisos del sistema van por el hilo de la campanita sin remitente humano.
alter table public.platform_message alter column sender_id drop not null;

-- Fuente única de los requisitos. Para sumar o sacar uno: tocar este objeto y
-- REQUIREMENTS en lib/publication.ts (orden, etiqueta y link de cada clave).
create or replace function private.org_publish_requirements(p_org bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'logo', coalesce(btrim(o.logo_url), '') <> '',
    'description', coalesce(btrim(o.description), '') <> '',
    'branch', exists (
      select 1 from public.branch b
      where b.organization_id = o.id and b.active and b.address_id is not null
    ),
    -- ponytail: una campaña que vence por fecha no dispara nada; el club se
    -- despublica en el próximo cambio. La regla madre no vence, así que en la
    -- práctica no pasa.
    'points', exists (
      select 1 from public.points_rule r
      where r.organization_id = o.id and r.is_active
        and (r.is_default or r.end_date is null or r.end_date >= current_date)
    ),
    'reward', exists (
      select 1 from public.product p
      where p.organization_id = o.id and p.stock > 0
    )
  )
  from public.organization o
  where o.id = p_org;
$$;

create or replace function private.org_publish_complete(p_org bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select bool_and(value = 'true'::jsonb)
     from jsonb_each(private.org_publish_requirements(p_org))),
    false
  );
$$;

-- Publicar solo si cumple (validación del servidor, aunque se haga un UPDATE a mano).
create or replace function private.guard_organization_publication()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.published_at := null;
    new.auto_unpublished_at := null;
  elsif new.published_at is not null and old.published_at is null then
    if not private.org_publish_complete(new.id) then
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

drop trigger if exists guard_organization_publication on public.organization;
create trigger guard_organization_publication
  before insert or update of published_at on public.organization
  for each row execute function private.guard_organization_publication();

-- Despublica y avisa por la campanita si un club publicado dejó de cumplir.
create or replace function private.enforce_org_publication(p_org bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_missing text;
begin
  if p_org is null
     or not exists (select 1 from public.organization where id = p_org and published_at is not null)
     or private.org_publish_complete(p_org) then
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

create or replace function private.trg_enforce_org_publication()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'organization' then
    perform private.enforce_org_publication(new.id);
    return null;
  end if;
  perform private.enforce_org_publication(old.organization_id);
  if tg_op = 'UPDATE' and new.organization_id is distinct from old.organization_id then
    perform private.enforce_org_publication(new.organization_id);
  end if;
  return null;
end;
$$;

-- Un alta nunca hace fallar un requisito: alcanza con UPDATE y DELETE.
drop trigger if exists enforce_org_publication on public.organization;
create trigger enforce_org_publication
  after update of logo_url, description on public.organization
  for each row execute function private.trg_enforce_org_publication();

drop trigger if exists enforce_org_publication on public.branch;
create trigger enforce_org_publication
  after update or delete on public.branch
  for each row execute function private.trg_enforce_org_publication();

drop trigger if exists enforce_org_publication on public.points_rule;
create trigger enforce_org_publication
  after update or delete on public.points_rule
  for each row execute function private.trg_enforce_org_publication();

drop trigger if exists enforce_org_publication on public.product;
create trigger enforce_org_publication
  after update or delete on public.product
  for each row execute function private.trg_enforce_org_publication();

-- Lo que lee la tarjeta del sidebar. NULL si no administra la org.
create or replace function public.organization_publication_status(p_org bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'requirements', private.org_publish_requirements(o.id),
    'published_at', o.published_at,
    'auto_unpublished_at', o.auto_unpublished_at
  )
  from public.organization o
  where o.id = p_org and private.can_manage_org(p_org);
$$;

revoke all on function public.organization_publication_status(bigint) from public, anon;
grant execute on function public.organization_publication_status(bigint) to authenticated;

-- Socio = tiene (o tuvo) membresía. Security definer para no entrar en
-- recursión con las policies de beneficiary_organization, que leen organization.
create or replace function private.is_org_beneficiary(p_org bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.beneficiary_organization bo
    join public.beneficiary b on b.id = bo.beneficiary_id
    where bo.organization_id = p_org and b.auth_user_id = auth.uid()
  );
$$;

-- Un club sin publicar solo lo ven sus socios y su staff. Como las policies de
-- beneficiary_organization (alta incluida) exigen poder ver la org, esto también
-- frena el alta por Explorar, QR o link, en las 2 apps y las 2 webs, sin build.
drop policy if exists mobile_users_can_read_organizations on public.organization;
create policy mobile_users_can_read_organizations on public.organization
  for select to authenticated
  using (
    (not hidden_by_admin and (published_at is not null or private.is_org_beneficiary(id)))
    or exists (
      select 1 from public.app_user au
      where au.auth_user_id = auth.uid() and au.organization_id = organization.id
    )
  );

create or replace function public.explore_org_locations()
returns table (
  organization_id bigint,
  country text,
  state text,
  city text,
  latitude double precision,
  longitude double precision
)
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select br.organization_id, a.country, a.state, a.city, a.latitude, a.longitude
  from branch br
  join address a on a.id = br.address_id
  join organization o on o.id = br.organization_id
  where br.active and o.is_public and not o.hidden_by_admin and o.published_at is not null;
$$;

-- Migración: quedan publicados solo los que ya cumplen (decisión del 07/12/2026).
update public.organization set published_at = now()
where published_at is null and private.org_publish_complete(id);
