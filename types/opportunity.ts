import type { OpportunityCategory, OpportunityStatus } from '@/schemas/opportunity.schema';

export type Opportunity = {
  id: number;
  organization_id: number;
  category: OpportunityCategory;
  reason: string;
  detail: {
    features?: { feature: string; usage: number; limit: number }[];
    sales?: number;
    last_sale?: string;
    last_operation?: string;
    last_login?: string;
    beneficiaries?: number;
    current?: number;
    previous?: number;
    ends_at?: string;
    next_plan?: string | null;
  };
  status: OpportunityStatus;
  assigned_to: string | null;
  last_contact_at: string | null;
  next_follow_up_at: string | null;
  notes: string | null;
  detected_at: string;
  organization: {
    name: string;
    plan: string;
    contact_email: string | null;
    contact_phone: string | null;
    branch: { phone: string | null }[];
  } | null;
};

export type OpportunityOwner = {
  organization_id: number;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
};
