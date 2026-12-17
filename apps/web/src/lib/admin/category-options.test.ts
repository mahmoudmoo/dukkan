import { beforeEach, describe, expect, it, vi } from 'vitest';

import { categories } from '@/test/fixtures';

import { loadCategoryOptions } from './category-options';

const catalog = vi.hoisted(() => ({ fetchCategories: vi.fn() }));
vi.mock('@/lib/catalog/server', () => catalog);

beforeEach(() => {
  catalog.fetchCategories.mockReset().mockResolvedValue(categories);
});

describe('loadCategoryOptions', () => {
  it('names each category in the page language', async () => {
    await expect(loadCategoryOptions('en')).resolves.toContainEqual({
      key: 'sports',
      name: 'Sports',
    });
    await expect(loadCategoryOptions('ar')).resolves.toContainEqual({
      key: 'sports',
      name: 'رياضة',
    });
  });

  it('answers null when the catalog cannot be read', async () => {
    catalog.fetchCategories.mockRejectedValue(new Error('down'));
    await expect(loadCategoryOptions('en')).resolves.toBeNull();
  });
});
