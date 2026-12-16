import { type Provider } from '@nestjs/common';

import { AppConfigService } from '../config/app-config.service';
import { BlobStorage } from './blob-storage';
import { FakeBlobStorage } from './fake-blob.storage';
import { VercelBlobStorage } from './vercel-blob.storage';

/**
 * Picks the storage from validated config. `fake` never reaches production (`EnvSchema` refuses
 * it there), so production always uses Vercel Blob, which answers UPLOADS_DISABLED until the
 * token is set.
 */
export function createBlobStorage(config: AppConfigService): BlobStorage {
  if (config.get('BLOB_PROVIDER') === 'fake') {
    return new FakeBlobStorage(config.get('BLOB_LOCAL_DIR'));
  }
  return new VercelBlobStorage(config.get('BLOB_READ_WRITE_TOKEN'));
}

export const blobStorageProvider: Provider = {
  provide: BlobStorage,
  inject: [AppConfigService],
  useFactory: createBlobStorage,
};
