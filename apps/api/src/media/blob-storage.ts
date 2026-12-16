/** A file stored for public download. */
export interface StoredBlob {
  /** Absolute `https://` URL (Vercel Blob) or a web-app path (`/uploads/…`) to show it from. */
  url: string;
}

/** This deployment has no image storage configured, so nothing can be uploaded. */
export class UploadsDisabledError extends Error {
  constructor() {
    super('Image storage is not configured (BLOB_READ_WRITE_TOKEN is not set)');
    this.name = 'UploadsDisabledError';
  }
}

/**
 * Stores uploaded files where browsers can fetch them, never on the API itself (Standards §10).
 * An abstract class (not an interface) so it can be the Nest injection token; the provider picks
 * Vercel Blob or the local fake from config (see blob-storage.provider.ts).
 */
export abstract class BlobStorage {
  /**
   * Stores `bytes` under `pathname` (e.g. `products/<uuid>.webp`), never overwriting.
   *
   * @throws UploadsDisabledError when storage is not configured on this deployment.
   */
  abstract put(pathname: string, bytes: Buffer, contentType: string): Promise<StoredBlob>;
}
