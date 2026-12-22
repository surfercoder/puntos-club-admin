'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { requirePlatformAdmin } from '@/lib/auth/require-user';
import { errorText } from '@/lib/error-handler';
import { createAdminClient } from '@/lib/supabase/admin';

const CouponSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/),
    percent_off: z.coerce.number().int().min(1).max(100),
    discount_months: z.coerce.number().int().min(1).max(36),
    plans: z.array(z.enum(['advance', 'pro'])).min(1),
    starts_on: z.iso.date(),
    ends_on: z.iso.date(),
  })
  .refine((c) => c.ends_on >= c.starts_on, { path: ['ends_on'] });

export async function createCoupon(input: unknown): Promise<{ error?: string }> {
  await requirePlatformAdmin();
  const parsed = CouponSchema.safeParse(input);
  if (!parsed.success) return { error: await errorText('coupon.invalidForm') };

  const { error } = await createAdminClient().from('coupon').insert(parsed.data);
  if (error) {
    return { error: await errorText(error.code === '23505' ? 'coupon.duplicate' : 'coupon.saveFailed') };
  }
  revalidatePath('/dashboard/coupon');
  return {};
}

export async function deleteCoupon(id: number): Promise<{ error?: string }> {
  await requirePlatformAdmin();
  const { error } = await createAdminClient().from('coupon').delete().eq('id', id);
  if (error) {
    // 23503 = ya lo usó algún club: el cron necesita el % hasta que venza.
    return { error: await errorText(error.code === '23503' ? 'coupon.inUse' : 'coupon.saveFailed') };
  }
  revalidatePath('/dashboard/coupon');
  return {};
}
