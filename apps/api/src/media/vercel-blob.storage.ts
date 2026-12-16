import { put } from '@vercel/blob';

import { BlobStorage, type StoredBlob, UploadsDisabledError } from './blob-storage';

/** The `put` function of `@vercel/blob`, injectable so unit tests never reach the network. */
export type BlobPut = typeof put;

/** One year: an uploaded file never changes, because every upload gets a fresh random name. */
const CACHE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

/**
 * Vercel Blob, in production. Files are public (product photos) and never overwritten: a name
 * collision is an error rather than a silent replacement of another product's image.
 */
export class VercelBlobStorage extends BlobStorage {
  constructor(
    private readonly token: string | undefined,
    private readonly putBlob: BlobPut = put,
  ) {
    super();
  }

  async put(pathname: string, bytes: Buffer, contentType: string): Promise<StoredBlob> {
    if (this.token === undefined) {
      throw new UploadsDisabledError();
    }
    const blob = await this.putBlob(pathname, bytes, {
      access: 'public',
      token: this.token,
      contentType,
      addRandomSuffix: false,
      allowOverwrite: false,
      cacheControlMaxAge: CACHE_MAX_AGE_SECONDS,
    });
    return { url: blob.url };
  }
}
