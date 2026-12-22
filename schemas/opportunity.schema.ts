import { z } from 'zod';

// Los mismos valores y topes que los CHECK de la migracion 20261222_opportunity.
export const OPPORTUNITY_CATEGORIES = ['activation', 'growth', 'low_usage', 'retention'] as const;
export type OpportunityCategory = (typeof OPPORTUNITY_CATEGORIES)[number];

export const OPPORTUNITY_STATUSES = ['new', 'contacted', 'following', 'resolved', 'discarded'] as const;
export type OpportunityStatus = (typeof OPPORTUNITY_STATUSES)[number];

const optionalDate = z
  .string()
  .trim()
  .transform((v) => v || null)
  .pipe(z.iso.date().nullable());

export const OpportunityUpdateSchema = z.object({
  id: z.coerce.number().int().positive(),
  status: z.enum(OPPORTUNITY_STATUSES),
  assigned_to: z.string().trim().max(120, 'assignedTooLong').transform((v) => v || null),
  last_contact_at: optionalDate,
  next_follow_up_at: optionalDate,
  notes: z.string().trim().max(4000, 'notesTooLong').transform((v) => v || null),
});
