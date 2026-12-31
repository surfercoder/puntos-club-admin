'use client';

import { useEffect, useReducer, useState } from 'react';
import { Building2, Check, ChevronDown, ChevronUp, Eye, EyeOff, Info, Loader2, Phone, Store, UserCog } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ImageUpload } from '@/components/ui/image-upload';
import { GoogleAddressAutocomplete } from '@/components/ui/google-address-autocomplete';
import type { GoogleAddressComponents } from '@/components/ui/google-address-autocomplete';
import { checkEmailAvailable, checkOrgNameAvailable, type OnboardingStep2Data } from '@/actions/onboarding/actions';
import { PasswordStrengthChecklist } from '@/components/onboarding/password-strength-checklist';
import { allRulesPass } from '@/components/onboarding/password-rules';
import { INDUSTRIES } from '@/lib/industries';

// ── State & Reducer ──────────────────────────────────────────────────────────

interface Step2State {
  orgName: string;
  businessName: string;
  taxId: string;
  industry: string;
  logoUrl: string | null;
  adultsOnly: boolean;
  branchName: string;
  branchPhone: string;
  address: GoogleAddressComponents | null;
  showCashier: boolean;
  cashierFirstName: string;
  cashierLastName: string;
  cashierEmail: string;
  cashierPassword: string;
  cashierConfirmPassword: string;
  showPassword: boolean;
  showConfirmPassword: boolean;
  errors: Record<string, string>;
}

type Step2Action =
  | { type: 'SET_FIELD'; field: keyof Step2State; value: Step2State[keyof Step2State] }
  | { type: 'TOGGLE'; field: 'adultsOnly' | 'showCashier' | 'showPassword' | 'showConfirmPassword' }
  | { type: 'SET_ERRORS'; errors: Record<string, string> };

function reducer(state: Step2State, action: Step2Action): Step2State {
  switch (action.type) {
    case 'SET_FIELD':
      return { ...state, [action.field]: action.value };
    case 'TOGGLE':
      return { ...state, [action.field]: !state[action.field] };
    case 'SET_ERRORS':
      return { ...state, errors: action.errors };
  }
}

function buildInitialState(initialData?: OnboardingStep2Data | null): Step2State {
  // Se guarda el código si coincide con un rubro sugerido; el input muestra lo que se escribió.
  // ponytail: al volver al paso se ve el código ("retail") en vez del label; el submit lo vuelve a reconocer.
  return {
    orgName: initialData?.org.name ?? '',
    businessName: initialData?.org.business_name ?? '',
    taxId: initialData?.org.tax_id ?? '',
    industry: initialData?.org.industry ?? '',
    logoUrl: initialData?.org.logo_url ?? null,
    adultsOnly: initialData?.org.adults_only ?? false,
    branchName: initialData?.branch.name ?? '',
    branchPhone: initialData?.branch.phone ?? '',
    address: initialData?.address
      ? {
          street: initialData.address.street,
          number: initialData.address.number,
          city: initialData.address.city,
          state: initialData.address.state,
          zip_code: initialData.address.zip_code,
          country: initialData.address.country ?? '',
          formatted_address: initialData.address.formatted_address ?? '',
          place_id: initialData.address.place_id ?? '',
          latitude: initialData.address.latitude,
          longitude: initialData.address.longitude,
        }
      : null,
    showCashier: !!initialData?.cashier,
    cashierFirstName: initialData?.cashier?.first_name ?? '',
    cashierLastName: initialData?.cashier?.last_name ?? '',
    cashierEmail: initialData?.cashier?.email ?? '',
    cashierPassword: initialData?.cashier?.password ?? '',
    cashierConfirmPassword: initialData?.cashier?.password ?? '',
    showPassword: false,
    showConfirmPassword: false,
    errors: {},
  };
}

// ── Sub-components ───────────────────────────────────────────────────────────

interface AddressSectionProps {
  state: Step2State;
  dispatch: React.Dispatch<Step2Action>;
  t: ReturnType<typeof useTranslations>;
}

function AddressSection({ state, dispatch, t }: AddressSectionProps) {
  return (
    <div className="space-y-2">
      <Label htmlFor="address">
        {t('branchAddress')} <span className="text-destructive">*</span>
      </Label>
      <GoogleAddressAutocomplete
        id="address"
        placeholder={t('addressPlaceholder')}
        defaultValue={state.address?.formatted_address ?? ''}
        onPlaceSelected={(place) => dispatch({ type: 'SET_FIELD', field: 'address', value: place })}
      />
      {state.errors.address && <p className="text-xs text-destructive">{state.errors.address}</p>}
      {state.address && (
        <div className="rounded-md bg-brand-green/10 border border-brand-green/30 px-3 py-2 text-sm text-brand-green">
          📍 {state.address.formatted_address}
        </div>
      )}
      <div className="flex items-start gap-2 rounded-md bg-primary/10 border border-primary/30 px-3 py-2 text-xs text-primary">
        <Info className="size-4 mt-0.5 shrink-0" />
        <span>{t('firstBranchHint')}</span>
      </div>
    </div>
  );
}

interface CashierSectionProps {
  state: Step2State;
  dispatch: React.Dispatch<Step2Action>;
  t: ReturnType<typeof useTranslations>;
  tCommon: ReturnType<typeof useTranslations>;
}

function CashierSection({ state, dispatch, t, tCommon }: CashierSectionProps) {
  const setText = (field: keyof Step2State) => (e: React.ChangeEvent<HTMLInputElement>) =>
    dispatch({ type: 'SET_FIELD', field, value: e.target.value });

  return (
    <div className="rounded-xl border border-dashed border-border overflow-hidden">
      <button
        type="button"
        onClick={() => dispatch({ type: 'TOGGLE', field: 'showCashier' })}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/50 transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-pink/10">
            <UserCog className="size-4 text-brand-pink" />
          </div>
          <div>
            <p className="text-sm font-medium text-foreground">
              {t('createCashier')}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('cashierOptional')}
            </p>
          </div>
        </div>
        {state.showCashier ? (
          <ChevronUp className="size-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        )}
      </button>

      {state.showCashier && (
        <div className="border-t border-dashed border-border p-4 space-y-4 bg-muted/30">
          <div className="flex items-start gap-2 rounded-md bg-brand-pink/10 border border-brand-pink/30 px-3 py-2 text-xs text-brand-pink">
            <Info className="size-4 mt-0.5 shrink-0" />
            <span>{t('cashierHint')}</span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cashierFirstName">{tCommon('name')}</Label>
              <Input
                id="cashierFirstName"
                placeholder={t('cashierFirstNamePlaceholder')}
                value={state.cashierFirstName}
                onChange={setText('cashierFirstName')}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cashierLastName">{tCommon('lastName')}</Label>
              <Input
                id="cashierLastName"
                placeholder={t('cashierLastNamePlaceholder')}
                value={state.cashierLastName}
                onChange={setText('cashierLastName')}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cashierEmail">
              {t('cashierEmail')} <span className="text-destructive">*</span>
            </Label>
            <Input
              id="cashierEmail"
              type="email"
              placeholder={t('cashierEmailPlaceholder')}
              value={state.cashierEmail}
              onChange={setText('cashierEmail')}
            />
            {state.errors.cashierEmail && (
              <p className="text-xs text-destructive">{state.errors.cashierEmail}</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cashierPassword">
                {tCommon('password')} <span className="text-destructive">*</span>
              </Label>
              <div className="relative">
                <Input
                  id="cashierPassword"
                  type={state.showPassword ? 'text' : 'password'}
                  placeholder={t('passwordPlaceholder')}
                  className="pr-9"
                  value={state.cashierPassword}
                  onChange={setText('cashierPassword')}
                />
                <button
                  type="button"
                  aria-label={state.showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  onClick={() => dispatch({ type: 'TOGGLE', field: 'showPassword' })}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  tabIndex={-1}
                >
                  {state.showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              <PasswordStrengthChecklist password={state.cashierPassword} />
              {state.errors.cashierPassword && (
                <p className="text-xs text-destructive">{state.errors.cashierPassword}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cashierConfirmPassword">
                {t('confirmPassword')} <span className="text-destructive">*</span>
              </Label>
              <div className="relative">
                <Input
                  id="cashierConfirmPassword"
                  type={state.showConfirmPassword ? 'text' : 'password'}
                  placeholder={t('confirmPasswordPlaceholder')}
                  className="pr-9"
                  value={state.cashierConfirmPassword}
                  onChange={setText('cashierConfirmPassword')}
                />
                <button
                  type="button"
                  aria-label={state.showConfirmPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  onClick={() => dispatch({ type: 'TOGGLE', field: 'showConfirmPassword' })}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  tabIndex={-1}
                >
                  {state.showConfirmPassword ? (
                    <EyeOff className="size-4" />
                  ) : (
                    <Eye className="size-4" />
                  )}
                </button>
              </div>
              {state.errors.cashierConfirmPassword && (
                <p className="text-xs text-destructive">{state.errors.cashierConfirmPassword}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main Component ───────────────────────────────────────────────────────────

interface Step2Props {
  onNext: (data: OnboardingStep2Data) => void | Promise<void>;
  onBack: () => void;
  initialData?: OnboardingStep2Data | null;
  ownerEmail?: string;
  /** Campos de pago (plan pago): van justo antes de los botones. */
  children?: React.ReactNode;
  /** Mientras se arma el pago de Mercado Pago. */
  submitting?: boolean;
  submitLabel?: React.ReactNode;
}

export function Step2Company({ onNext, onBack, initialData, ownerEmail, children, submitting = false, submitLabel }: Step2Props) {
  const t = useTranslations('Onboarding.step2');
  const tCommon = useTranslations('Common');
  const tIndustries = useTranslations('Dashboard.clubProfile.industries');
  const [state, dispatch] = useReducer(reducer, initialData, buildInitialState);
  const [nameStatus, setNameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [checkingEmail, setCheckingEmail] = useState(false);

  // Dos clubes con el mismo nombre confunden al beneficiario, asi que se avisa
  // mientras se escribe en vez de fallar recien al crear la organizacion.
  const orgName = state.orgName.trim();
  useEffect(() => {
    if (!orgName || orgName === initialData?.org.name) {
      setNameStatus('idle');
      return;
    }
    setNameStatus('checking');
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await checkOrgNameAvailable(orgName);
      if (cancelled) return;
      setNameStatus(result === 'unknown' ? 'idle' : result);
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [orgName, initialData?.org.name]);

  const setText = (field: keyof Step2State) => (e: React.ChangeEvent<HTMLInputElement>) =>
    dispatch({ type: 'SET_FIELD', field, value: e.target.value });

  const cashierHasData =
    state.showCashier &&
    (state.cashierEmail || state.cashierPassword || state.cashierFirstName || state.cashierLastName);

  const toIndustry = (value: string) =>
    INDUSTRIES.find((code) => code === value || tIndustries(code).toLowerCase() === value.toLowerCase()) ?? value;

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!state.orgName.trim()) errs.orgName = t('validation.businessNameRequired');
    else if (nameStatus === 'taken') errs.orgName = t('validation.businessNameTaken');
    if (!state.industry.trim()) errs.industry = t('validation.industryRequired');
    if (!state.branchName.trim()) errs.branchName = t('validation.branchNameRequired');
    if (!state.address) errs.address = t('validation.branchAddressRequired');
    if (cashierHasData) {
      if (!state.cashierEmail.trim()) errs.cashierEmail = t('validation.cashierEmailRequired');
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.cashierEmail))
        errs.cashierEmail = t('validation.cashierEmailInvalid');
      // auth.users es uno solo: con el email del dueño el alta del cajero falla y no hay cajero.
      else if (ownerEmail && state.cashierEmail.trim().toLowerCase() === ownerEmail.trim().toLowerCase())
        errs.cashierEmail = t('validation.cashierEmailSameAsOwner');
      if (!state.cashierPassword) errs.cashierPassword = t('validation.passwordRequired');
      else if (!allRulesPass(state.cashierPassword))
        errs.cashierPassword = t('validation.passwordWeak');
      if (state.cashierPassword !== state.cashierConfirmPassword)
        errs.cashierConfirmPassword = t('validation.passwordsMismatch');
    }
    return errs;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      dispatch({ type: 'SET_ERRORS', errors: validationErrors });
      return;
    }
    // El email del cajero no puede tener cuenta en ninguna de las tres apps
    // (auth.users es uno solo): si no, el alta falla al final y no hay cajero.
    // 'unknown' deja seguir; completeOnboarding vuelve a chequear antes de crear nada.
    if (cashierHasData) {
      setCheckingEmail(true);
      // Si la server action falla, se trata como 'unknown' y no queda trabado el boton.
      const emailStatus = await checkEmailAvailable(state.cashierEmail.trim()).catch(() => 'unknown' as const);
      setCheckingEmail(false);
      if (emailStatus === 'taken') {
        dispatch({ type: 'SET_ERRORS', errors: { cashierEmail: t('validation.cashierEmailTaken') } });
        return;
      }
    }
    dispatch({ type: 'SET_ERRORS', errors: {} });

    await onNext({
      org: {
        name: state.orgName.trim(),
        business_name: state.businessName.trim() || undefined,
        tax_id: state.taxId.trim() || undefined,
        industry: toIndustry(state.industry.trim()),
        logo_url: state.logoUrl || undefined,
        adults_only: state.adultsOnly,
      },
      address: {
        street: state.address!.street,
        number: state.address!.number,
        city: state.address!.city,
        state: state.address!.state,
        zip_code: state.address!.zip_code,
        country: state.address!.country,
        place_id: state.address!.place_id,
        latitude: state.address!.latitude,
        longitude: state.address!.longitude,
        formatted_address: state.address!.formatted_address,
      },
      branch: {
        name: state.branchName.trim(),
        phone: state.branchPhone.trim() || undefined,
      },
      cashier: cashierHasData
        ? {
            email: state.cashierEmail.trim(),
            password: state.cashierPassword,
            first_name: state.cashierFirstName.trim() || undefined,
            last_name: state.cashierLastName.trim() || undefined,
          }
        : undefined,
    });
  };

  return (
    <form onSubmit={handleSubmit}>
      {/* Bloquea campos y Volver mientras se chequea el email: si no, onNext sale con datos viejos. */}
      <fieldset disabled={checkingEmail || submitting} className="min-w-0 space-y-6">
      <div className="space-y-2">
        <Label htmlFor="orgName">
          {t('businessName')} <span className="text-destructive">*</span>
        </Label>
        <div className="relative">
          <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            id="orgName"
            placeholder={t('businessNamePlaceholder')}
            className="pl-9"
            value={state.orgName}
            onChange={setText('orgName')}
          />
        </div>
        {state.errors.orgName && <p className="text-xs text-destructive">{state.errors.orgName}</p>}
        {nameStatus === 'checking' && (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="size-3 animate-spin" /> {t('nameChecking')}
          </p>
        )}
        {nameStatus === 'available' && (
          <p className="flex items-center gap-1.5 text-xs text-brand-green">
            <Check className="size-3" /> {t('nameAvailable')}
          </p>
        )}
        {nameStatus === 'taken' && !state.errors.orgName && (
          <p className="text-xs text-destructive">{t('validation.businessNameTaken')}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="industry">
          {t('industry')} <span className="text-destructive">*</span>
        </Label>
        <Input
          id="industry"
          list="industry-options"
          placeholder={t('industryPlaceholder')}
          value={state.industry}
          onChange={setText('industry')}
        />
        <datalist id="industry-options">
          {INDUSTRIES.map((code) => (
            <option key={code} value={tIndustries(code)} />
          ))}
        </datalist>
        {state.errors.industry && <p className="text-xs text-destructive">{state.errors.industry}</p>}
      </div>

      <div className="flex items-start gap-2">
        <Checkbox
          id="adultsOnly"
          checked={state.adultsOnly}
          onCheckedChange={() => dispatch({ type: 'TOGGLE', field: 'adultsOnly' })}
          className="mt-0.5"
        />
        <div className="space-y-1">
          <Label htmlFor="adultsOnly" className="cursor-pointer">{t('adultsOnly')}</Label>
          <p className="text-xs text-muted-foreground">{t('adultsOnlyHint')}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="businessName">{t('legalName')}</Label>
          <Input
            id="businessName"
            placeholder={t('legalNamePlaceholder')}
            value={state.businessName}
            onChange={setText('businessName')}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="taxId">{t('taxId')}</Label>
          <Input
            id="taxId"
            placeholder={t('taxIdPlaceholder')}
            value={state.taxId}
            onChange={setText('taxId')}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label>{t('businessLogo')}</Label>
        <ImageUpload
          value={state.logoUrl}
          onChange={(url) => dispatch({ type: 'SET_FIELD', field: 'logoUrl', value: url })}
          bucket="logos"
          path="organizations"
          maxSizeMB={2}
          aspectRatio="square"
          maxHeight={200}
        />
        <p className="text-xs text-muted-foreground">{t('logoHint')}</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="branchName">
          {t('branchName')} <span className="text-destructive">*</span>
        </Label>
        <div className="relative">
          <Store className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            id="branchName"
            placeholder={t('branchNamePlaceholder')}
            className="pl-9"
            value={state.branchName}
            onChange={setText('branchName')}
          />
        </div>
        {state.errors.branchName && <p className="text-xs text-destructive">{state.errors.branchName}</p>}
      </div>

      <AddressSection state={state} dispatch={dispatch} t={t} />

      <div className="space-y-2">
        <Label htmlFor="branchPhone">{t('branchPhone')}</Label>
        <div className="relative">
          <Phone className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            id="branchPhone"
            type="tel"
            placeholder={t('branchPhonePlaceholder')}
            className="pl-9"
            value={state.branchPhone}
            onChange={setText('branchPhone')}
          />
        </div>
      </div>

      <CashierSection state={state} dispatch={dispatch} t={t} tCommon={tCommon} />

      {children}

      <div className="flex gap-3 pt-2">
        <Button type="button" variant="outline" onClick={onBack} className="flex-1">
          {tCommon('back')}
        </Button>
        <Button type="submit" className="flex-1" disabled={nameStatus === 'taken'}>
          {submitting && <Loader2 className="mr-2 size-4 animate-spin" />}
          {submitLabel ?? tCommon('continue')}
        </Button>
      </div>
      </fieldset>
    </form>
  );
}
