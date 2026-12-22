import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { CouponForm, DeleteCouponButton } from '@/components/dashboard/coupon/coupon-form';
import { ListTableHeader } from '@/components/dashboard/shared/list-table-header';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';
import { getCurrentUser } from '@/lib/auth/get-current-user';
import { isAdmin } from '@/lib/auth/roles';
import { createClient } from '@/lib/supabase/server';

export default async function CouponPage() {
  const [t, user, supabase] = await Promise.all([
    getTranslations('Dashboard.coupon'),
    getCurrentUser(),
    createClient(),
  ]);
  if (!user || !isAdmin(user)) notFound();

  const { data, error } = await supabase
    .from('coupon')
    .select('id, code, percent_off, discount_months, plans, starts_on, ends_on, subscription(count)')
    .order('created_at', { ascending: false });

  if (error) return <div>{t('error')}</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-muted-foreground">{t('description')}</p>
      </div>

      <CouponForm />

      <div className="rounded-lg border">
        <Table>
          <ListTableHeader
            columns={[
              { label: t('fields.code') },
              { label: t('fields.percentOff') },
              { label: t('fields.discountMonths') },
              { label: t('fields.plans') },
              { label: t('validity') },
              { label: t('uses') },
              { label: '', className: 'text-right' },
            ]}
          />
          <TableBody>
            {data && data.length > 0 ? (
              data.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-mono font-medium">{c.code}</TableCell>
                  <TableCell>{c.percent_off}%</TableCell>
                  <TableCell>{c.discount_months}</TableCell>
                  <TableCell className="space-x-1">
                    {(c.plans as string[]).map((p) => (
                      <Badge key={p} variant="secondary">{t(`plans.${p}`)}</Badge>
                    ))}
                  </TableCell>
                  <TableCell>{c.starts_on} → {c.ends_on}</TableCell>
                  <TableCell>{(c.subscription as { count: number }[])[0]?.count ?? 0}</TableCell>
                  <TableCell className="text-right">
                    <DeleteCouponButton id={c.id} code={c.code} />
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell className="py-4 text-center" colSpan={7}>{t('empty')}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
