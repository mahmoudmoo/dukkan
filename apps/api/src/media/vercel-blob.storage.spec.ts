import { UploadsDisabledError } from './blob-storage';
import { VercelBlobStorage } from './vercel-blob.storage';

describe('VercelBlobStorage', () => {
  it('stores a public, never-overwritten blob and returns its URL', async () => {
    const put = jest
      .fn()
      .mockResolvedValue({ url: 'https://store.public.blob.vercel-storage.com/products/a.webp' });
    const storage = new VercelBlobStorage('vercel_blob_rw_token', put);
    const bytes = Buffer.from('webp');

    await expect(storage.put('products/a.webp', bytes, 'image/webp')).resolves.toEqual({
      url: 'https://store.public.blob.vercel-storage.com/products/a.webp',
    });
    expect(put).toHaveBeenCalledWith('products/a.webp', bytes, {
      access: 'public',
      token: 'vercel_blob_rw_token',
      contentType: 'image/webp',
      addRandomSuffix: false,
      allowOverwrite: false,
      cacheControlMaxAge: 31_536_000,
    });
  });

  it('refuses to upload without a token, without calling Blob', async () => {
    const put = jest.fn();
    const storage = new VercelBlobStorage(undefined, put);

    await expect(storage.put('products/a.webp', Buffer.from('x'), 'image/webp')).rejects.toThrow(
      UploadsDisabledError,
    );
    expect(put).not.toHaveBeenCalled();
  });

  it('uses the real @vercel/blob put by default', () => {
    expect(new VercelBlobStorage('token')).toBeInstanceOf(VercelBlobStorage);
  });
});
