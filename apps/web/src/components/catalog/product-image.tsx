import Image, { type ImageProps } from 'next/image';

import { isDisplayableImage } from '@/lib/catalog/image';

/** `next/image` for a product photo; a photo from an unknown host leaves the frame empty. */
export function ProductImage({ src, ...props }: Readonly<ImageProps & { src: string }>) {
  if (!isDisplayableImage(src)) return null;
  return <Image src={src} {...props} />;
}
