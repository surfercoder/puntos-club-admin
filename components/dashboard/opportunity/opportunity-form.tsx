'use client';

import { startTransition, useActionState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { updateOpportunityAction } from '@/actions/dashboard/opportunity/actions';
import { Button } from '@/components/ui/button';
import FieldError from '@/components/ui/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { EMPTY_ACTION_STATE } from '@/lib/action-state';
import { OPPORTUNITY_STATUSES } from '@/schemas/opportunity.schema';
import type { Opportunity } from '@/types/opportunity';

export function OpportunityForm({ opportunity: o }: { opportunity: Opportunity }) {
  const t = useTranslations('Dashboard.opportunities');
  const [state, formAction, pending] = useActionState(updateOpportunityAction, EMPTY_ACTION_STATE);
  const id = (field: string) => `${field}-${o.id}`;

  useEffect(() => {
    if (state.status === 'success') toast.success(state.message);
    else if (state.status === 'error') toast.error(state.message || t('invalid'));
  }, [state, t]);

  // Sin `action={formAction}`: React resetea el form al resolver la acción, aunque falle,
  // y el admin perdería lo que escribió.
  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  };

  return (
    <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={onSubmit}>
      <input name="id" type="hidden" value={o.id} />
      <div className="space-y-1">
        <Label htmlFor={id('status')}>{t('fields.status')}</Label>
        <select
          className="h-9 w-full rounded-md border bg-background px-3 text-sm"
          aria-label={t('fields.status')}
          defaultValue={o.status}
          id={id('status')}
          name="status"
        >
          {OPPORTUNITY_STATUSES.map((s) => (
            <option key={s} value={s}>{t(`statuses.${s}.label`)}</option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={id('assigned_to')}>{t('fields.assignedTo')}</Label>
        <Input defaultValue={o.assigned_to ?? ''} id={id('assigned_to')} maxLength={120} name="assigned_to" />
        <FieldError actionState={state} name="assigned_to" />
      </div>
      <div className="space-y-1">
        <Label htmlFor={id('last_contact_at')}>{t('fields.lastContactAt')}</Label>
        <Input defaultValue={o.last_contact_at ?? ''} id={id('last_contact_at')} name="last_contact_at" type="date" />
      </div>
      <div className="space-y-1">
        <Label htmlFor={id('next_follow_up_at')}>{t('fields.nextFollowUpAt')}</Label>
        <Input defaultValue={o.next_follow_up_at ?? ''} id={id('next_follow_up_at')} name="next_follow_up_at" type="date" />
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor={id('notes')}>{t('fields.notes')}</Label>
        <Textarea defaultValue={o.notes ?? ''} id={id('notes')} maxLength={4000} name="notes" rows={3} />
        <FieldError actionState={state} name="notes" />
      </div>
      <div className="flex justify-end sm:col-span-2">
        <Button disabled={pending} type="submit">{pending ? t('saving') : t('save')}</Button>
      </div>
    </form>
  );
}
