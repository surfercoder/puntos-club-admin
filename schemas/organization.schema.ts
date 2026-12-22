import { z } from 'zod';

export const OrganizationSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  business_name: z.string().nullable().optional(),
  tax_id: z.string().nullable().optional(),
  public_info: z.string().nullable().optional(),
  logo_url: z.string().nullable().optional(),
  creation_date: z.string().optional(), // Accept ISO string, default handled by DB
  is_public: z.boolean().optional(),
});

export const OrganizationVisibilitySchema = z.object({
  is_public: z.boolean(),
});


/** Dirección principal del club; sólo estos campos llegan a la tabla address. */
export const ClubProfileAddressSchema = z.object({
  street: z.string(),
  number: z.string(),
  city: z.string(),
  state: z.string(),
  zip_code: z.string(),
  country: z.string().nullable(),
  place_id: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
});

/**
 * Campos del "Perfil del Club" que el owner puede editar.
 *
 * Es una allowlist a propósito: la acción escribe sobre su propia organización,
 * así que RLS no la frena, y sin este filtro un `plan: 'pro'` colado en el
 * payload se guardaría igual.
 */
export const ClubProfileSchema = z.object({
  name: z.string().min(1),
  business_name: z.string().nullable(),
  tax_id: z.string().nullable(),
  description: z.string().nullable(),
  contact_email: z.string().trim().toLowerCase().nullable(),
  contact_phone: z.string().nullable(),
  website: z.string().nullable(),
  industry: z.string().nullable(),
  logo_url: z.string().nullable(),
  brand_color: z.string().regex(/^#[0-9A-F]{6}$/).nullable().optional(),
  is_public: z.boolean(),
  show_in_explore: z.boolean(),
  allow_new_members: z.boolean(),
  requires_approval: z.boolean(),
  email_notifications: z.boolean(),
  adults_only: z.boolean(),
  invitation_code: z.string().nullable(),
  welcome_message: z.string().nullable(),
  points_label: z.string(),
  timezone: z.string().nullable(),
  address: ClubProfileAddressSchema.optional(),
});

const optionalText = (max: number) =>
  z.string().trim().max(max).transform((v) => v || null);

/**
 * Ficha del owner (superadmin): los 9 datos editables del ticket. El teléfono y
 * el correo de contacto son los de la org (los mismos que muestran el detector
 * y el perfil público), no el login del owner: ese es el de auth.users.
 */
export const OwnerProfileSchema = z.object({
  first_name: z.string().trim().min(1, 'firstNameRequired').max(80),
  last_name: z.string().trim().min(1, 'lastNameRequired').max(80),
  contact_phone: optionalText(40),
  contact_email: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v) => v || null)
    .pipe(z.email('emailInvalid').nullable()),
  name: z.string().trim().min(1, 'nameRequired').max(120),
  industry: optionalText(80),
  street: z.string().trim().max(120),
  number: z.string().trim().max(20),
  city: z.string().trim().max(80),
  state: z.string().trim().max(80),
  zip_code: z.string().trim().max(20),
  business_name: optionalText(160),
  tax_id: optionalText(20),
  internal_notes: optionalText(4000),
  account_manager: optionalText(120),
});
