import { createHash } from 'node:crypto';

/** The product fields its search vector is made from. */
export interface ProductDocumentParts {
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  categoryNameAr: string;
  categoryNameEn: string;
}

/**
 * The text a product is embedded from: `nameEn | nameAr | category en / ar | descriptionEn |
 * descriptionAr`. Both languages go into one vector, so an Arabic query finds a product by its
 * English words and the other way round. Whitespace inside a field is collapsed; the text is
 * otherwise left as written (the model reads Arabic spelling variants itself).
 */
export function buildProductDocument(parts: ProductDocumentParts): string {
  const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
  return [
    parts.nameEn,
    parts.nameAr,
    `${clean(parts.categoryNameEn)} / ${clean(parts.categoryNameAr)}`,
    parts.descriptionEn,
    parts.descriptionAr,
  ]
    .map(clean)
    .join(' | ');
}

/**
 * Fingerprint of what was embedded: the model and the exact text. When it has not changed since
 * the stored vector was made, saving the product again does not pay for a new embedding.
 */
export function documentHash(model: string, text: string): string {
  return createHash('sha256').update(model).update('\n').update(text).digest('hex');
}
