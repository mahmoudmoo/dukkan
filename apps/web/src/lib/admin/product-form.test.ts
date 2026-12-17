import { describe, expect, it } from 'vitest';

import { PRODUCT_IMAGE_MAX_BYTES, type AdminProduct } from '@dukkan/shared';

import {
  EMPTY_PRODUCT_FORM,
  formValuesOf,
  imageProblemOf,
  productFormResolver,
  toCreateInput,
  toUpdateInput,
  type ProductFormValues,
} from './product-form';

const filled: ProductFormValues = {
  nameAr: 'سجادة يوجا',
  nameEn: 'Yoga Mat',
  descriptionAr: 'سجادة مريحة',
  descriptionEn: 'A comfortable mat',
  categoryKey: 'sports',
  priceEgp: '450',
  compareAtPriceEgp: '',
  stock: '12',
  imageUrl: '/uploads/products/mat.png',
  active: true,
};

const stored: AdminProduct = {
  id: 'clproduct00000000000001',
  slug: 'yoga-mat',
  nameAr: 'سجادة يوجا',
  nameEn: 'Yoga Mat',
  descriptionAr: 'سجادة مريحة',
  descriptionEn: 'A comfortable mat',
  categoryKey: 'sports',
  priceEgp: 450,
  compareAtPriceEgp: 600,
  discountPercent: 25,
  stock: 12,
  imageUrl: '/seed/mat.jpg',
  active: true,
  embeddingStatus: 'INDEXED',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

async function errorsOf(values: ProductFormValues) {
  const result = await productFormResolver(values, undefined, {
    fields: {},
    shouldUseNativeValidation: false,
  });
  return Object.fromEntries(
    Object.entries(result.errors).map(([field, error]) => [field, error.message]),
  );
}

describe('productFormResolver', () => {
  it('accepts a complete product', async () => {
    await expect(errorsOf(filled)).resolves.toEqual({});
  });

  it('names one problem per empty field', async () => {
    await expect(errorsOf(EMPTY_PRODUCT_FORM)).resolves.toEqual({
      nameAr: 'required',
      nameEn: 'required',
      descriptionAr: 'required',
      descriptionEn: 'required',
      categoryKey: 'categoryRequired',
      priceEgp: 'priceInvalid',
      stock: 'stockInvalid',
      imageUrl: 'imageRequired',
    });
  });

  it('rejects blanks, over-long names, fractions and out-of-range numbers', async () => {
    await expect(
      errorsOf({
        ...filled,
        nameAr: '   ',
        nameEn: 'x'.repeat(121),
        priceEgp: '12.5',
        stock: '-1',
        compareAtPriceEgp: 'abc',
      }),
    ).resolves.toEqual({
      nameAr: 'required',
      nameEn: 'tooLong',
      priceEgp: 'priceInvalid',
      stock: 'stockInvalid',
      compareAtPriceEgp: 'priceInvalid',
    });
    await expect(errorsOf({ ...filled, priceEgp: '1000001' })).resolves.toEqual({
      priceEgp: 'priceInvalid',
    });
  });

  it('wants the old price above the price', async () => {
    await expect(errorsOf({ ...filled, compareAtPriceEgp: '450' })).resolves.toEqual({
      compareAtPriceEgp: 'compareAtMustExceedPrice',
    });
    await expect(errorsOf({ ...filled, compareAtPriceEgp: '451' })).resolves.toEqual({});
    await expect(
      errorsOf({ ...EMPTY_PRODUCT_FORM, priceEgp: '100', compareAtPriceEgp: '90' }),
    ).resolves.toMatchObject({ compareAtPriceEgp: 'compareAtMustExceedPrice' });
  });
});

describe('toCreateInput', () => {
  it('turns the boxes into the API body, an empty old price into null', () => {
    expect(toCreateInput({ ...filled, nameEn: '  Yoga Mat  ' })).toEqual({
      nameAr: 'سجادة يوجا',
      nameEn: 'Yoga Mat',
      descriptionAr: 'سجادة مريحة',
      descriptionEn: 'A comfortable mat',
      categoryKey: 'sports',
      priceEgp: 450,
      compareAtPriceEgp: null,
      stock: 12,
      imageUrl: '/uploads/products/mat.png',
      active: true,
    });
  });
});

describe('toUpdateInput', () => {
  const initial = formValuesOf(stored);

  it('loads a stored product into the boxes', () => {
    expect(initial).toMatchObject({ priceEgp: '450', compareAtPriceEgp: '600', stock: '12' });
    expect(formValuesOf({ ...stored, compareAtPriceEgp: null }).compareAtPriceEgp).toBe('');
  });

  it('sends only what changed', () => {
    expect(toUpdateInput({ ...initial, priceEgp: '399', active: false }, initial)).toEqual({
      priceEgp: 399,
      active: false,
    });
    expect(toUpdateInput({ ...initial, compareAtPriceEgp: '' }, initial)).toEqual({
      compareAtPriceEgp: null,
    });
  });

  it('answers undefined when nothing changed', () => {
    expect(toUpdateInput({ ...initial, stock: ' 12 ' }, initial)).toBeUndefined();
  });
});

describe('imageProblemOf', () => {
  const file = (type: string, size = 10) => new File([new Uint8Array(size)], 'photo', { type });

  it('takes JPG, PNG and WebP up to 2 MB', () => {
    expect(imageProblemOf(file('image/jpeg'))).toBeNull();
    expect(imageProblemOf(file('image/png', PRODUCT_IMAGE_MAX_BYTES))).toBeNull();
    expect(imageProblemOf(file('image/webp'))).toBeNull();
  });

  it('refuses other types and bigger files', () => {
    expect(imageProblemOf(file('image/gif'))).toBe('imageType');
    expect(imageProblemOf(file('application/pdf'))).toBe('imageType');
    expect(imageProblemOf(file('image/png', PRODUCT_IMAGE_MAX_BYTES + 1))).toBe('imageTooLarge');
  });
});
