import type { OpportunityCategory, OpportunityStatus } from '@/schemas/opportunity.schema';

import type { PlanType } from './plan';

export type OwnerProfile = {
  organization: {
    id: number;
    name: string;
    industry: string | null;
    logo_url: string | null;
    plan: PlanType;
    previous_plan: PlanType | null;
    plan_changed_at: string | null;
    published_at: string | null;
    hidden_by_admin: boolean;
    contact_email: string | null;
    contact_phone: string | null;
    business_name: string | null;
    tax_id: string | null;
    creation_date: string;
  };
  /** Teléfono de la primera sucursal que tenga, por si la org no cargó uno propio. */
  branchPhone: string | null;
  owner: { id: number; first_name: string | null; last_name: string | null; email: string | null } | null;
  address: { street: string | null; number: string | null; city: string | null; state: string | null; zip_code: string | null } | null;
  crm: { account_manager: string | null; internal_notes: string | null };
  usage: {
    beneficiaries: number;
    operations: number;
    rewards: number;
    redemptions: number;
    branches: number;
    cashiers: number;
    lastOperation: string | null;
  };
  history: {
    id: number;
    category: OpportunityCategory;
    status: OpportunityStatus;
    assigned_to: string | null;
    last_contact_at: string | null;
    notes: string | null;
    detected_at: string;
  }[];
};
