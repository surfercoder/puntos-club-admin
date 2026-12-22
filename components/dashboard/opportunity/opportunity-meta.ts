import { Activity, HeartPulse, Rocket, TrendingUp, type LucideIcon } from 'lucide-react';

import type { OpportunityCategory, OpportunityStatus } from '@/schemas/opportunity.schema';

/** Tarjetas del detector, mismos colores que el mockup del ticket. */
export const CATEGORY_STYLE: Record<OpportunityCategory, { slug: string; icon: LucideIcon; card: string; icon_: string }> = {
  activation: { slug: 'activacion', icon: Rocket, card: 'bg-blue-50 dark:bg-blue-950/40', icon_: 'text-blue-600' },
  growth: { slug: 'crecimiento', icon: TrendingUp, card: 'bg-green-50 dark:bg-green-950/40', icon_: 'text-green-700' },
  low_usage: { slug: 'baja-utilizacion', icon: Activity, card: 'bg-amber-50 dark:bg-amber-950/40', icon_: 'text-amber-600' },
  retention: { slug: 'retencion', icon: HeartPulse, card: 'bg-rose-50 dark:bg-rose-950/40', icon_: 'text-rose-600' },
};

export const STATUS_DOT: Record<OpportunityStatus, string> = {
  new: 'bg-blue-400',
  contacted: 'bg-amber-400',
  following: 'bg-purple-400',
  resolved: 'bg-green-500',
  discarded: 'bg-gray-400',
};
