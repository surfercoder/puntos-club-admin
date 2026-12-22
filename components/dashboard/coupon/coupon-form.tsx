'use client';

import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';

import { createCoupon, deleteCoupon } from '@/actions/dashboard/coupon/actions';
import { ConfirmDeleteDialog } from '@/components/dashboard/shared/confirm-delete-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function CouponForm() {
  const t = useTranslations('Dashboard.coupon');
  const [saving, setSaving] = useState(false);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    setSaving(true);
    let result: Awaited<ReturnType<typeof createCoupon>>;
    try {
      result = await createCoupon({ ...Object.fromEntries(fd), plans: fd.getAll('plans') });
    } catch {
      toast.error(t('requestFailed'));
      return;
    } finally {
      setSaving(false);
    }
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(t('created'));
    form.reset();
  };

  return (
    <form onSubmit={onSubmit} className="grid gap-4 rounded-lg border p-4 sm:grid-cols-3">
      <div className="space-y-1.5">
        <Label htmlFor="code">{t('fields.code')}</Label>
        <Input id="code" name="code" required placeholder="PUNTOS2027" className="uppercase" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="percent_off">{t('fields.percentOff')}</Label>
        <Input id="percent_off" name="percent_off" type="number" min={1} max={100} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="discount_months">{t('fields.discountMonths')}</Label>
        <Input id="discount_months" name="discount_months" type="number" min={1} max={36} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="starts_on">{t('fields.startsOn')}</Label>
        <Input id="starts_on" name="starts_on" type="date" required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ends_on">{t('fields.endsOn')}</Label>
        <Input id="ends_on" name="ends_on" type="date" required />
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">{t('fields.plans')}</legend>
        <div className="flex gap-4 pt-2 text-sm">
          {(['advance', 'pro'] as const).map((plan) => (
            <label key={plan} className="flex items-center gap-2">
              <input type="checkbox" name="plans" value={plan} defaultChecked /> {t(`plans.${plan}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-xs text-muted-foreground sm:col-span-2">{t('help')}</p>
      <Button type="submit" disabled={saving} className="sm:justify-self-end">
        {t('createButton')}
      </Button>
    </form>
  );
}

export function DeleteCouponButton({ id, code }: { id: number; code: string }) {
  const t = useTranslations('Dashboard.coupon');
  const tCommon = useTranslations('Common');
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const onConfirm = async () => {
    setDeleting(true);
    let result: Awaited<ReturnType<typeof deleteCoupon>>;
    try {
      result = await deleteCoupon(id);
    } catch {
      toast.error(t('requestFailed'));
      return;
    } finally {
      setDeleting(false);
    }
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(t('deleted'));
    setOpen(false);
  };

  return (
    <ConfirmDeleteDialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button size="sm" variant="destructive" aria-label={tCommon('delete')}>
          <Trash2 className="size-4" />
        </Button>
      }
      title={t('deleteTitle')}
      description={t('deleteConfirm', { code })}
      isDeleting={deleting}
      onConfirm={onConfirm}
      cancelLabel={tCommon('cancel')}
      confirmLabel={deleting ? tCommon('loading') : tCommon('delete')}
    />
  );
}
