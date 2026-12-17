import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { refreshStoreCatalog } from '@/lib/catalog/refresh';
import { api } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { router } from '@/test/navigation';
import { renderWithIntl } from '@/test/render';
import { PRODUCT_IMAGE_MAX_BYTES, type AdminProduct } from '@dukkan/shared';

import ar from '../../../../messages/ar.json';
import en from '../../../../messages/en.json';
import { ProductEditor } from './product-editor';
import { ProductForm } from './product-form';

vi.mock('@/i18n/navigation', async () =>
  (await import('@/test/navigation')).navigation('/admin/products/new'),
);
vi.mock('@/lib/catalog/refresh', () => ({
  refreshStoreCatalog: vi.fn(() => Promise.resolve(true)),
}));

const categories = [
  { key: 'sports', name: 'Sports' },
  { key: 'home', name: 'Home' },
];

const stored: AdminProduct = {
  id: 'clmat000000000000000001',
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

/** A labelled control; the label may end with the required mark. */
const field = (label: string) =>
  screen.getByLabelText((content) => content === label || content === `${label}*`);

const png = (size = 10) => new File([new Uint8Array(size)], 'mat.png', { type: 'image/png' });

function serveUpload(
  answer: () => Response = () =>
    HttpResponse.json({ url: '/uploads/products/new.png' }, { status: 201 }),
) {
  let uploads = 0;
  server.use(
    http.post(api('/admin/uploads/product-image'), () => {
      uploads += 1;
      return answer();
    }),
  );
  return () => uploads;
}

beforeEach(() => {
  router.push.mockReset();
  vi.mocked(refreshStoreCatalog).mockClear();
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('ProductForm (%s)', (locale, messages) => {
  const t = messages.admin.products.form;

  it('shows the field errors from the shared schema before sending anything', async () => {
    let posted = false;
    server.use(
      http.post(api('/admin/products'), () => {
        posted = true;
        return HttpResponse.json(stored, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderWithIntl(<ProductForm categories={categories} />, locale, { toasts: true });

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.newTitle);
    await user.type(field(t.priceEgp), '100');
    await user.type(screen.getByLabelText(t.compareAtPriceEgp), '90');
    await user.click(screen.getByRole('button', { name: t.save }));

    expect(await screen.findAllByText(t.errors.required)).toHaveLength(4);
    expect(screen.getByText(t.errors.categoryRequired, { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText(t.errors.stockInvalid)).toBeInTheDocument();
    expect(screen.getByText(t.errors.compareAtMustExceedPrice)).toBeInTheDocument();
    expect(screen.getByText(t.errors.imageRequired)).toBeInTheDocument();
    expect(field(t.nameAr)).toHaveAttribute('aria-invalid', 'true');
    expect(posted).toBe(false);
  });

  it('creates a product, then goes back to the list with the re-indexing toast', async () => {
    let body: unknown;
    server.use(
      http.post(api('/admin/products'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ ...stored, embeddingStatus: 'PENDING' }, { status: 201 });
      }),
    );
    serveUpload();
    const user = userEvent.setup();
    renderWithIntl(<ProductForm categories={categories} />, locale, { toasts: true });

    await user.type(field(t.nameAr), 'سجادة يوجا');
    await user.type(field(t.nameEn), 'Yoga Mat');
    await user.type(field(t.descAr), 'سجادة مريحة');
    await user.type(field(t.descEn), 'A comfortable mat');
    await user.selectOptions(field(t.category), 'sports');
    await user.type(field(t.priceEgp), '450');
    await user.type(field(t.stock), '12');
    await user.upload(screen.getByLabelText(t.image, { selector: 'input' }), png());
    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.save })).toBeEnabled();
    });
    await user.click(screen.getByRole('switch', { name: t.active }));
    await user.click(screen.getByRole('button', { name: t.save }));

    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith('/admin/products');
    });
    expect(body).toEqual({
      nameAr: 'سجادة يوجا',
      nameEn: 'Yoga Mat',
      descriptionAr: 'سجادة مريحة',
      descriptionEn: 'A comfortable mat',
      categoryKey: 'sports',
      priceEgp: 450,
      compareAtPriceEgp: null,
      stock: 12,
      imageUrl: '/uploads/products/new.png',
      active: false,
    });
    expect(await screen.findByText(t.saved)).toBeInTheDocument();
    // The store drops its cached catalog, so the new product shows there on the next visit.
    expect(refreshStoreCatalog).toHaveBeenCalledOnce();
  });

  it('checks the picked image before uploading, and previews a good one', async () => {
    const uploads = serveUpload();
    const user = userEvent.setup({ applyAccept: false });
    renderWithIntl(<ProductForm categories={categories} />, locale, { toasts: true });
    const input = screen.getByLabelText(t.image, { selector: 'input' });

    await user.upload(input, new File(['%PDF'], 'mat.pdf', { type: 'application/pdf' }));
    expect(screen.getByRole('alert')).toHaveTextContent(t.errors.imageType);
    await user.upload(input, png(PRODUCT_IMAGE_MAX_BYTES + 1));
    expect(screen.getByRole('alert')).toHaveTextContent(t.errors.imageTooLarge);
    expect(uploads()).toBe(0);

    await user.upload(input, png());
    expect(await screen.findByRole('img', { name: t.imagePreview })).toHaveAttribute(
      'src',
      'blob:preview',
    );
    await waitFor(() => {
      expect(uploads()).toBe(1);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('takes a dropped image too', async () => {
    const uploads = serveUpload();
    renderWithIntl(<ProductForm categories={categories} />, locale, { toasts: true });
    const zone = screen.getByTestId('image-drop-zone');

    fireEvent.dragOver(zone);
    expect(zone).toHaveClass('border-primary');
    fireEvent.drop(zone, { dataTransfer: { files: [png()] } });

    await waitFor(() => {
      expect(uploads()).toBe(1);
    });
    expect(zone).not.toHaveClass('border-primary');
  });

  it('explains a refused upload and drops its preview', async () => {
    serveUpload(() =>
      HttpResponse.json(
        { error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'x', requestId: 'r1' } },
        { status: 415 },
      ),
    );
    const user = userEvent.setup();
    renderWithIntl(<ProductForm categories={categories} />, locale, { toasts: true });

    await user.upload(screen.getByLabelText(t.image, { selector: 'input' }), png());

    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.imageType);
    expect(screen.queryByRole('img', { name: t.imagePreview })).not.toBeInTheDocument();
  });

  it('asks before leaving with unsaved changes', async () => {
    const user = userEvent.setup();
    renderWithIntl(<ProductForm categories={categories} />, locale, { toasts: true });

    await user.click(screen.getByRole('link', { name: t.back }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.type(field(t.nameEn), 'Mat');
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);

    await user.click(screen.getByRole('link', { name: t.cancel }));
    const dialog = await screen.findByRole('dialog', { name: t.unsavedTitle });
    await user.click(within(dialog).getByRole('button', { name: t.unsavedStay }));
    expect(router.push).not.toHaveBeenCalled();

    await user.click(screen.getByRole('link', { name: t.back }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: t.unsavedLeave }),
    );
    expect(router.push).toHaveBeenCalledWith('/admin/products');
  });
});

describe('ProductForm editing', () => {
  it('sends only the changed fields', async () => {
    let body: unknown;
    server.use(
      http.patch(api(`/admin/products/${stored.id}`), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ ...stored, priceEgp: 399, embeddingStatus: 'PENDING' });
      }),
    );
    const user = userEvent.setup();
    renderWithIntl(<ProductForm categories={categories} product={stored} />, 'en', {
      toasts: true,
    });

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Edit product');
    expect(screen.getByRole('img', { name: 'Product image preview' })).toBeInTheDocument();
    const price = field('Price (EGP)');
    await user.clear(price);
    await user.type(price, '399');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith('/admin/products');
    });
    expect(body).toEqual({ priceEgp: 399 });
    expect(refreshStoreCatalog).toHaveBeenCalledOnce();
  });

  it('still saves when the store cannot drop its cached catalog', async () => {
    vi.mocked(refreshStoreCatalog).mockRejectedValueOnce(new Error('offline'));
    server.use(
      http.patch(api(`/admin/products/${stored.id}`), () =>
        HttpResponse.json({ ...stored, stock: 3, embeddingStatus: 'PENDING' }),
      ),
    );
    const user = userEvent.setup();
    renderWithIntl(<ProductForm categories={categories} product={stored} />, 'en', {
      toasts: true,
    });

    const stock = field('Stock');
    await user.clear(stock);
    await user.type(stock, '3');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith('/admin/products');
    });
    expect(await screen.findByText('Saved — re-indexing for search')).toBeInTheDocument();
  });

  it('goes back without a request when nothing changed', async () => {
    const user = userEvent.setup();
    renderWithIntl(<ProductForm categories={categories} product={stored} />, 'en', {
      toasts: true,
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(router.push).toHaveBeenCalledWith('/admin/products');
  });

  it('puts the server field errors next to their fields', async () => {
    server.use(
      http.patch(api(`/admin/products/${stored.id}`), () =>
        HttpResponse.json(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid request',
              requestId: 'r1',
              details: [{ path: 'compareAtPriceEgp', message: 'compareAtMustExceedPrice' }],
            },
          },
          { status: 400 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderWithIntl(<ProductForm categories={categories} product={stored} />, 'en', {
      toasts: true,
    });

    await user.type(field('Stock'), '0');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('The old price must be above the price')).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it.each([
    ['SLUG_TAKEN', 409, 'Another product with this name was just saved. Try again.'],
    ['INTERNAL_ERROR', 500, "Couldn't save the product. Try again."],
  ])('explains a %s answer', async (code, status, text) => {
    server.use(
      http.patch(api(`/admin/products/${stored.id}`), () =>
        HttpResponse.json({ error: { code, message: 'x', requestId: 'r1' } }, { status }),
      ),
    );
    const user = userEvent.setup();
    renderWithIntl(<ProductForm categories={categories} product={stored} />, 'en', {
      toasts: true,
    });

    await user.type(field('Stock'), '0');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });
});

describe('ProductEditor', () => {
  it('loads the product into the form', async () => {
    server.use(http.get(api(`/admin/products/${stored.id}`), () => HttpResponse.json(stored)));
    renderWithIntl(<ProductEditor id={stored.id} categories={categories} />, 'ar', {
      toasts: true,
    });

    expect(screen.getByTestId('product-loading')).toBeInTheDocument();
    expect(await screen.findByDisplayValue('Yoga Mat')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('تعديل منتج');
  });

  it('says when the product is gone', async () => {
    server.use(
      http.get(api(`/admin/products/${stored.id}`), () =>
        HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'x', requestId: 'r1' } },
          { status: 404 },
        ),
      ),
    );
    renderWithIntl(<ProductEditor id={stored.id} categories={categories} />, 'en', {
      toasts: true,
    });

    expect(await screen.findByText("This product doesn't exist anymore.")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to products' })).toHaveAttribute(
      'href',
      '/admin/products',
    );
  });

  it('offers a retry when it cannot load', async () => {
    let fail = true;
    server.use(
      http.get(api(`/admin/products/${stored.id}`), () =>
        fail ? new HttpResponse(null, { status: 503 }) : HttpResponse.json(stored),
      ),
    );
    const user = userEvent.setup();
    renderWithIntl(<ProductEditor id={stored.id} categories={categories} />, 'en', {
      toasts: true,
    });

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load this product.");
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByDisplayValue('Yoga Mat')).toBeInTheDocument();
  });
});
