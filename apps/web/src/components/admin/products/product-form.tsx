'use client';

import { ArrowLeft, Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { Controller, useForm, type FieldError } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { DirectionalIcon } from '@/components/ui/directional-icon';
import { FormField } from '@/components/ui/form-field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import { Link, useRouter } from '@/i18n/navigation';
import {
  EMPTY_PRODUCT_FORM,
  formValuesOf,
  productFormResolver,
  toCreateInput,
  toUpdateInput,
  type ProductField,
  type ProductFormValues,
} from '@/lib/admin/product-form';
import { useSaveProduct, type SaveProductInput } from '@/lib/admin/products-api';
import { ApiRequestError } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import type { AdminProduct } from '@dukkan/shared';

import { ImageUpload } from './image-upload';

import type { CategoryOption } from './products-view';

const PRODUCTS_PATH = '/admin/products';

const fieldClasses = 'min-h-11 rounded-[10px] border-[#E4DEF5]';

/** Server-side field problems the form can show next to the field (others become one alert). */
const SERVER_FIELD_ERRORS = new Map<string, { field: ProductField; key: string }>([
  [
    'compareAtPriceEgp:compareAtMustExceedPrice',
    { field: 'compareAtPriceEgp', key: 'compareAtMustExceedPrice' },
  ],
  ['categoryKey:categoryUnknown', { field: 'categoryKey', key: 'categoryRequired' }],
  ['imageUrl:imageUrlInvalid', { field: 'imageUrl', key: 'imageRequired' }],
]);

type FormProblem = 'saveFailed' | 'slugTaken';

interface ProductFormProps {
  categories: readonly CategoryOption[];
  /** The product being edited; absent for a new one. */
  product?: AdminProduct;
}

/**
 * New / edit product (prototype `a-edit`): both names and descriptions side by side, category,
 * price, optional old price, stock, the active switch and the photo. Checked with the API's own
 * schema before it is sent; an edit sends only the fields that changed. After saving it goes back
 * to the list, which shows the product "Indexing…". Leaving with unsaved changes asks first.
 */
export function ProductForm({ categories, product }: ProductFormProps) {
  const t = useTranslations('admin.products.form');
  const toast = useToast();
  const router = useRouter();
  const save = useSaveProduct();
  const [initial] = useState<ProductFormValues>(() =>
    product === undefined ? EMPTY_PRODUCT_FORM : formValuesOf(product),
  );
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [saved, setSaved] = useState(false);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isDirty },
  } = useForm<ProductFormValues>({
    resolver: productFormResolver,
    defaultValues: initial,
    mode: 'onTouched',
  });
  const guarded = isDirty && !saved;

  useEffect(() => {
    if (!guarded) return undefined;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [guarded]);

  const onBusyChange = useCallback((busy: boolean) => {
    setUploading(busy);
  }, []);

  const errorText = (error: FieldError | undefined) =>
    error?.message === undefined ? undefined : t(`errors.${error.message}` as 'errors.required');

  const leave = () => {
    router.push(PRODUCTS_PATH);
  };
  const leaveOrAsk = (event: MouseEvent) => {
    if (!guarded) return;
    event.preventDefault();
    setConfirmLeave(true);
  };

  const showServerErrors = (error: unknown) => {
    if (error instanceof ApiRequestError && error.code === 'SLUG_TAKEN') {
      setProblem('slugTaken');
      return;
    }
    let placed = false;
    if (error instanceof ApiRequestError) {
      for (const { path, message } of error.details) {
        const known = SERVER_FIELD_ERRORS.get(`${path}:${message}`);
        if (known !== undefined) {
          setError(known.field, { type: 'server', message: known.key }, { shouldFocus: !placed });
          placed = true;
        }
      }
    }
    if (!placed) setProblem('saveFailed');
  };

  const submit = (values: ProductFormValues) => {
    setProblem(null);
    let input: SaveProductInput;
    if (product === undefined) {
      input = { kind: 'create', body: toCreateInput(values) };
    } else {
      const body = toUpdateInput(values, initial);
      if (body === undefined) {
        leave();
        return;
      }
      input = { kind: 'update', id: product.id, body };
    }
    save.mutate(input, {
      onSuccess: () => {
        setSaved(true);
        toast.show(t('saved'));
        leave();
      },
      onError: showServerErrors,
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <Link
        href={PRODUCTS_PATH}
        onClick={leaveOrAsk}
        className="text-primary-hover inline-flex min-h-11 items-center gap-1.5 self-start font-semibold underline-offset-2 hover:underline"
      >
        <DirectionalIcon icon={ArrowLeft} />
        {t('back')}
      </Link>
      <h1 className="font-display text-[26px] font-bold">
        {product === undefined ? t('newTitle') : t('editTitle')}
      </h1>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
        <form
          noValidate
          aria-label={product === undefined ? t('newTitle') : t('editTitle')}
          className="flex flex-col gap-5 rounded-2xl border border-[#E4DEF5] bg-white p-[22px]"
          onSubmit={(event) => {
            void handleSubmit(submit)(event);
          }}
        >
          <div className="grid gap-3.5 sm:grid-cols-2">
            <FormField label={t('nameAr')} required error={errorText(errors.nameAr)}>
              <Input dir="rtl" lang="ar" className={fieldClasses} {...register('nameAr')} />
            </FormField>
            <FormField label={t('nameEn')} required error={errorText(errors.nameEn)}>
              <Input dir="ltr" lang="en" className={fieldClasses} {...register('nameEn')} />
            </FormField>
            <FormField label={t('descAr')} required error={errorText(errors.descriptionAr)}>
              <Textarea
                dir="rtl"
                lang="ar"
                rows={4}
                className="rounded-[10px] border-[#E4DEF5]"
                {...register('descriptionAr')}
              />
            </FormField>
            <FormField label={t('descEn')} required error={errorText(errors.descriptionEn)}>
              <Textarea
                dir="ltr"
                lang="en"
                rows={4}
                className="rounded-[10px] border-[#E4DEF5]"
                {...register('descriptionEn')}
              />
            </FormField>
            <FormField label={t('category')} required error={errorText(errors.categoryKey)}>
              <Select className={fieldClasses} {...register('categoryKey')}>
                <option value="">{t('categoryPlaceholder')}</option>
                {categories.map(({ key, name }) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label={t('stock')} required error={errorText(errors.stock)}>
              <Input
                inputMode="numeric"
                dir="ltr"
                className={cn(fieldClasses, 'text-start')}
                {...register('stock')}
              />
            </FormField>
            <FormField label={t('priceEgp')} required error={errorText(errors.priceEgp)}>
              <Input
                inputMode="numeric"
                dir="ltr"
                className={cn(fieldClasses, 'text-start')}
                {...register('priceEgp')}
              />
            </FormField>
            <FormField
              label={t('compareAtPriceEgp')}
              hint={t('compareAtHint')}
              error={errorText(errors.compareAtPriceEgp)}
            >
              <Input
                inputMode="numeric"
                dir="ltr"
                className={cn(fieldClasses, 'text-start')}
                {...register('compareAtPriceEgp')}
              />
            </FormField>
            <div className="sm:col-span-2">
              <Controller
                control={control}
                name="imageUrl"
                render={({ field, fieldState }) => (
                  <ImageUpload
                    value={field.value}
                    onChange={(url) => {
                      field.onChange(url);
                    }}
                    onBusyChange={onBusyChange}
                    error={errorText(fieldState.error)}
                  />
                )}
              />
            </div>
            <Controller
              control={control}
              name="active"
              render={({ field }) => (
                <div className="flex min-h-11 items-center gap-3 sm:col-span-2">
                  <Switch
                    id="product-active"
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                  <Label htmlFor="product-active">{t('active')}</Label>
                </div>
              )}
            />
          </div>

          {problem === null ? null : (
            <p role="alert" className="text-danger rounded-lg bg-red-50 px-3 py-2 text-sm">
              {t(problem)}
            </p>
          )}

          <div className="flex flex-wrap gap-2.5">
            <Button
              type="submit"
              className="min-h-[46px] rounded-[10px] px-6 font-semibold"
              loading={save.isPending}
              disabled={uploading}
            >
              {save.isPending ? t('saving') : t('save')}
            </Button>
            <Link
              href={PRODUCTS_PATH}
              onClick={leaveOrAsk}
              className="inline-flex min-h-[46px] items-center rounded-[10px] border border-[#E4DEF5] bg-white px-6 font-semibold hover:bg-[#F6F3FD] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {t('cancel')}
            </Link>
          </div>
        </form>

        <aside className="flex flex-col gap-2 rounded-2xl bg-[#EEE8FF] p-[18px]">
          <p className="text-indigo flex items-center gap-2 font-bold">
            <Sparkles className="size-4" aria-hidden="true" />
            {t('aiBoxTitle')}
          </p>
          <p className="text-sm text-[#3D3366]">{t('aiBoxBody')}</p>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmLeave}
        onOpenChange={setConfirmLeave}
        title={t('unsavedTitle')}
        description={t('unsavedBody')}
        confirmLabel={t('unsavedLeave')}
        cancelLabel={t('unsavedStay')}
        destructive
        onConfirm={() => {
          setConfirmLeave(false);
          leave();
        }}
      />
    </div>
  );
}
