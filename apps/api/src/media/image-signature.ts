/** An image type the store accepts, with the file extension its stored name gets. */
export interface ImageType {
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: 'jpg' | 'png' | 'webp';
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const RIFF = [0x52, 0x49, 0x46, 0x46]; // "RIFF"
const WEBP = [0x57, 0x45, 0x42, 0x50]; // "WEBP"

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return (
    bytes.length >= offset + signature.length &&
    signature.every((byte, index) => bytes[offset + index] === byte)
  );
}

/**
 * Identifies an image by its first bytes ("magic bytes"), ignoring the file name and the
 * Content-Type the client declared. Threat: a file named `photo.jpg` sent as `image/jpeg` can be
 * an HTML page, a PDF or a script; trusting the label would let an admin account (or anyone who
 * stole its session) host arbitrary content on the store's image domain.
 *
 * @returns the detected type, or `undefined` for anything that is not JPEG, PNG or WebP.
 */
export function detectImageType(bytes: Uint8Array): ImageType | undefined {
  if (startsWith(bytes, JPEG_SIGNATURE)) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }
  if (startsWith(bytes, PNG_SIGNATURE)) {
    return { contentType: 'image/png', extension: 'png' };
  }
  // RIFF container: "RIFF", 4-byte size, then the form type "WEBP".
  if (startsWith(bytes, RIFF) && startsWith(bytes, WEBP, 8)) {
    return { contentType: 'image/webp', extension: 'webp' };
  }
  return undefined;
}
