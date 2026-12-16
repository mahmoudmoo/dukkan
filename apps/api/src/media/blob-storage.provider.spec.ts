import { createBlobStorage } from './blob-storage.provider';
import { FakeBlobStorage } from './fake-blob.storage';
import { VercelBlobStorage } from './vercel-blob.storage';

import type { AppConfigService } from '../config/app-config.service';

function config(values: Record<string, unknown>): AppConfigService {
  const map = new Map(Object.entries(values));
  return { get: (key: string) => map.get(key) } as unknown as AppConfigService;
}

describe('createBlobStorage', () => {
  it('uses the local fake when configured', () => {
    const storage = createBlobStorage(
      config({ BLOB_PROVIDER: 'fake', BLOB_LOCAL_DIR: '/tmp/uploads' }),
    );

    expect(storage).toBeInstanceOf(FakeBlobStorage);
  });

  it('uses Vercel Blob otherwise, with or without a token', () => {
    expect(
      createBlobStorage(config({ BLOB_PROVIDER: 'vercel', BLOB_READ_WRITE_TOKEN: 't' })),
    ).toBeInstanceOf(VercelBlobStorage);
    expect(createBlobStorage(config({ BLOB_PROVIDER: 'vercel' }))).toBeInstanceOf(
      VercelBlobStorage,
    );
  });
});
