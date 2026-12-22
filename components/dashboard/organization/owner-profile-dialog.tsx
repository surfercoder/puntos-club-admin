'use client';

import { ChevronRight, Pencil } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { startTransition, useActionState, useEffect, useState } from 'react';
import { toast } from 'sonner';

import { updateOwnerProfileAction } from '@/actions/dashboard/organization/owner-profile';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import FieldError from '@/components/ui/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { EMPTY_ACTION_STATE } from '@/lib/action-state';
import { INDUSTRIES } from '@/lib/industries';
import type { OwnerProfile } from '@/types/owner-profile';

type Props = { profile: OwnerProfile; className?: string };

export function OwnerProfileDialog({ profile, className }: Props) {
  const t = useTranslations('Dashboard.ownerProfile');
  const tIndustry = useTranslations('Dashboard.clubProfile.industries');
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(updateOwnerProfileAction, EMPTY_ACTION_STATE);
  const { organization: org, owner, address, crm } = profile;

  useEffect(() => {
    if (state.status === 'success') {
      toast.success(state.message);
      setOpen(false);
    } else if (state.status === 'error') {
      toast.error(state.message || t('invalid'));
    }
  }, [state, t]);

  // Sin `action={formAction}`: React resetea el form al resolver, aunque falle.
  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  };

  const field = (name: string, defaultValue: string | null | undefined, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1">
      <Label htmlFor={`owner-${name}`}>{t(`fields.${name}`)}</Label>
      <Input defaultValue={defaultValue ?? ''} id={`owner-${name}`} name={name} {...props} />
      <FieldError actionState={state} name={name} />
    </div>
  );

  const customIndustry = org.industry && !(INDUSTRIES as readonly string[]).includes(org.industry) ? org.industry : null;

  // Guardando no se cierra: si no, el éxito de un save viejo cerraría una edición nueva.
  return (
    <Dialog onOpenChange={(next) => setOpen(next || pending)} open={open}>
      <DialogTrigger asChild>
        <button className={className} type="button">
          <Pencil className="size-4" /> <span className="flex-1 text-left">{t('actions.edit')}</span> <ChevronRight className="size-4" />
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('actions.edit')}</DialogTitle>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={onSubmit}>
          <input name="organization_id" type="hidden" value={org.id} />
          <input name="owner_id" type="hidden" value={owner?.id ?? ''} />
          {owner ? (
            <>
              {field('first_name', owner.first_name, { maxLength: 80 })}
              {field('last_name', owner.last_name, { maxLength: 80 })}
            </>
          ) : (
            <>
              {/* Sin owner no hay a quién renombrar; el schema igual pide algo. */}
              <input name="first_name" type="hidden" value="-" />
              <input name="last_name" type="hidden" value="-" />
              <p className="text-sm text-muted-foreground sm:col-span-2">{t('noOwner')}</p>
            </>
          )}
          {field('contact_phone', org.contact_phone ?? profile.branchPhone, { maxLength: 40, type: 'tel' })}
          {field('contact_email', org.contact_email ?? owner?.email, { maxLength: 254, type: 'email' })}
          {field('name', org.name, { maxLength: 120 })}
          <div className="space-y-1">
            <Label htmlFor="owner-industry">{t('fields.industry')}</Label>
            <select
              className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              defaultValue={org.industry ?? ''}
              id="owner-industry"
              name="industry"
            >
              <option value="">—</option>
              {INDUSTRIES.map((i) => (
                <option key={i} value={i}>{tIndustry(i)}</option>
              ))}
              {customIndustry && <option value={customIndustry}>{customIndustry}</option>}
            </select>
          </div>
          {field('street', address?.street, { maxLength: 120 })}
          {field('number', address?.number, { maxLength: 20 })}
          {field('city', address?.city, { maxLength: 80 })}
          {field('state', address?.state, { maxLength: 80 })}
          {field('zip_code', address?.zip_code, { maxLength: 20 })}
          {field('business_name', org.business_name, { maxLength: 160 })}
          {field('tax_id', org.tax_id, { maxLength: 20 })}
          {field('account_manager', crm.account_manager, { maxLength: 120 })}
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="owner-internal_notes">{t('fields.internal_notes')}</Label>
            <Textarea defaultValue={crm.internal_notes ?? ''} id="owner-internal_notes" maxLength={4000} name="internal_notes" rows={4} />
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">{t('publicHint')}</p>
          <div className="sm:col-span-2">
            <Button disabled={pending} type="submit">{pending ? t('saving') : t('save')}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
