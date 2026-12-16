/**
 * How each category looks in the storefront (prototype `C`): its tint and the product photo on
 * its home card. The categories themselves (names, counts) come from the API; a category added
 * later without an entry here gets the neutral lilac look.
 */
interface CategoryLook {
  tint: string;
  image: string;
}

const LOOKS: ReadonlyMap<string, CategoryLook> = new Map([
  ['electronics', { tint: '#bfefe3', image: '/seed/p2.jpg' }],
  ['sports', { tint: '#ffe08a', image: '/seed/p4.jpg' }],
  ['fashion', { tint: '#ffcdbe', image: '/seed/p7.jpg' }],
  ['home', { tint: '#dcd2ff', image: '/seed/p9.jpg' }],
]);

const FALLBACK: CategoryLook = { tint: '#eee8ff', image: '/seed/p6.jpg' };

export function categoryLook(key: string): CategoryLook {
  return LOOKS.get(key) ?? FALLBACK;
}
