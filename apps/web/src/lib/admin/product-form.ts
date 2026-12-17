import {
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_TYPES,
  compareAtIsValid,
  ProductCreateSchema,
  type AdminProduct,
  type ProductCreateInput,
  type ProductUpdateInput,
} from '@dukkan/shared';

import type { FieldError, FieldErrors, Resolver } from 'react-hook-form';

/**
 * What the product form holds: text inputs keep strings (an empty price box is `''`, not 0), so
 * the values are turned into the API's shape only when they are checked or sent.
 */
export interface ProductFormValues {
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  categoryKey: string;
  priceEgp: string;
  /** Optional "before" price; `''` means none. */
  compareAtPriceEgp: string;
  stock: string;
  imageUrl: string;
  active: boolean;
}

export type ProductField = keyof ProductFormValues;

/** Message keys under `admin.products.form.errors`. */
export type ProductFieldErrorKey =
  | 'required'
  | 'tooLong'
  | 'categoryRequired'
  | 'priceInvalid'
  | 'compareAtMustExceedPrice'
  | 'stockInvalid'
  | 'imageRequired';

export const EMPTY_PRODUCT_FORM: ProductFormValues = {
  nameAr: '',
  nameEn: '',
  descriptionAr: '',
  descriptionEn: '',
  categoryKey: '',
  priceEgp: '',
  compareAtPriceEgp: '',
  stock: '',
  imageUrl: '',
  active: true,
};

/** The form's starting values for an existing product. */
export function formValuesOf(product: AdminProduct): ProductFormValues {
  return {
    nameAr: product.nameAr,
    nameEn: product.nameEn,
    descriptionAr: product.descriptionAr,
    descriptionEn: product.descriptionEn,
    categoryKey: product.categoryKey,
    priceEgp: String(product.priceEgp),
    compareAtPriceEgp: product.compareAtPriceEgp === null ? '' : String(product.compareAtPriceEgp),
    stock: String(product.stock),
    imageUrl: product.imageUrl,
    active: product.active,
  };
}

/** A number box: empty or not a number becomes NaN, which the schema rejects. */
function numberOf(value: string): number {
  const trimmed = value.trim();
  return trimmed === '' ? Number.NaN : Number(trimmed);
}

/** The values in the API's shape, before the shared schema checks them. */
export function toProductInput(values: ProductFormValues) {
  return {
    nameAr: values.nameAr,
    nameEn: values.nameEn,
    descriptionAr: values.descriptionAr,
    descriptionEn: values.descriptionEn,
    categoryKey: values.categoryKey,
    priceEgp: numberOf(values.priceEgp),
    compareAtPriceEgp:
      values.compareAtPriceEgp.trim() === '' ? null : numberOf(values.compareAtPriceEgp),
    stock: numberOf(values.stock),
    imageUrl: values.imageUrl,
    active: values.active,
  };
}

const FORM_FIELDS = new Set<string>(Object.keys(EMPTY_PRODUCT_FORM));

const blankOrTooLong = (value: string): ProductFieldErrorKey =>
  value.trim() === '' ? 'required' : 'tooLong';

function errorKeyOf(
  field: ProductField,
  message: string,
  values: ProductFormValues,
): ProductFieldErrorKey {
  switch (field) {
    case 'nameAr':
      return blankOrTooLong(values.nameAr);
    case 'nameEn':
      return blankOrTooLong(values.nameEn);
    case 'descriptionAr':
      return blankOrTooLong(values.descriptionAr);
    case 'descriptionEn':
      return blankOrTooLong(values.descriptionEn);
    case 'categoryKey':
      return 'categoryRequired';
    case 'compareAtPriceEgp':
      return message === 'compareAtMustExceedPrice' ? 'compareAtMustExceedPrice' : 'priceInvalid';
    case 'stock':
      return 'stockInvalid';
    case 'imageUrl':
      return 'imageRequired';
    default:
      return 'priceInvalid';
  }
}

/**
 * react-hook-form resolver backed by the API's own `ProductCreateSchema` (the same rules the
 * server applies). Each field gets the first problem found, as a message key the form translates.
 */
export const productFormResolver: Resolver<ProductFormValues> = (values) => {
  const parsed = ProductCreateSchema.safeParse(toProductInput(values));
  if (parsed.success) return { values, errors: {} };
  const errors = new Map<ProductField, FieldError>();
  for (const issue of parsed.error.issues) {
    const [field] = issue.path;
    if (typeof field !== 'string' || !FORM_FIELDS.has(field)) continue;
    const name = field as ProductField;
    if (errors.has(name)) continue;
    errors.set(name, { type: issue.code, message: errorKeyOf(name, issue.message, values) });
  }
  // The schema checks the two prices together only once every field is valid; the form says it
  // as soon as both prices are whole numbers in range.
  const { priceEgp, compareAtPriceEgp } = toProductInput(values);
  if (
    !errors.has('priceEgp') &&
    !errors.has('compareAtPriceEgp') &&
    !compareAtIsValid(priceEgp, compareAtPriceEgp)
  ) {
    errors.set('compareAtPriceEgp', { type: 'custom', message: 'compareAtMustExceedPrice' });
  }
  return { values: {}, errors: Object.fromEntries(errors) as FieldErrors<ProductFormValues> };
};

/** The checked create body (the resolver has already accepted the values). */
export function toCreateInput(values: ProductFormValues): ProductCreateInput {
  return ProductCreateSchema.parse(toProductInput(values));
}

/**
 * Only what changed since the product was loaded, so an edit never overwrites a field another
 * admin changed meanwhile. `undefined` when nothing changed.
 */
export function toUpdateInput(
  values: ProductFormValues,
  initial: ProductFormValues,
): ProductUpdateInput | undefined {
  const before = new Map<string, unknown>(Object.entries(toProductInput(initial)));
  const changed = Object.entries(toCreateInput(values)).filter(
    ([key, value]) => value !== before.get(key),
  );
  if (changed.length === 0) return undefined;
  return Object.fromEntries(changed);
}

export type ImageProblem = 'imageType' | 'imageTooLarge';

/** The browser-side check before an upload (the API checks the bytes again). */
export function imageProblemOf(file: File): ImageProblem | null {
  if (!new Set<string>(PRODUCT_IMAGE_TYPES).has(file.type)) return 'imageType';
  if (file.size > PRODUCT_IMAGE_MAX_BYTES) return 'imageTooLarge';
  return null;
}
