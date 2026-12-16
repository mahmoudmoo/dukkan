import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { FakeBlobStorage } from './fake-blob.storage';

describe('FakeBlobStorage', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'dukkan-uploads-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('writes the file under the folder and returns its /uploads URL', async () => {
    const storage = new FakeBlobStorage(dir);

    await expect(storage.put('products/a.png', Buffer.from('png'))).resolves.toEqual({
      url: '/uploads/products/a.png',
    });
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- per-test temp dir
    await expect(readFile(join(dir, 'products', 'a.png'), 'utf8')).resolves.toBe('png');
  });

  it('never overwrites an existing file', async () => {
    const storage = new FakeBlobStorage(dir);
    await storage.put('products/a.png', Buffer.from('first'));

    await expect(storage.put('products/a.png', Buffer.from('second'))).rejects.toThrow(/EEXIST/);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- per-test temp dir
    await expect(readFile(join(dir, 'products', 'a.png'), 'utf8')).resolves.toBe('first');
  });

  it.each(['../escape.png', 'products/../../escape.png', ''])(
    'refuses a pathname outside the folder (%j)',
    async (pathname) => {
      await expect(new FakeBlobStorage(dir).put(pathname, Buffer.from('x'))).rejects.toThrow(
        /escapes the uploads folder/,
      );
    },
  );
});
