import {
  BadRequestException,
  HttpException,
  HttpStatus,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { ErrorCode, PRODUCT_IMAGE_MAX_BYTES } from '@dukkan/shared';

import { JPEG_BYTES, PDF_BYTES, PNG_BYTES, WEBP_BYTES } from '../../test/fixtures/images';
import { BlobStorage, type StoredBlob, UploadsDisabledError } from './blob-storage';
import { MediaService } from './media.service';

const UUID_NAME = /^products\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

function makeService(put = jest.fn().mockResolvedValue({ url: 'https://blob.test/x' })) {
  class StubStorage extends BlobStorage {
    put(pathname: string, bytes: Buffer, contentType: string): Promise<StoredBlob> {
      return put(pathname, bytes, contentType) as Promise<StoredBlob>;
    }
  }
  return { service: new MediaService(new StubStorage()), put };
}

function file(buffer: Buffer) {
  return { buffer, size: buffer.length };
}

function responseOf(error: unknown): unknown {
  return error instanceof HttpException ? error.getResponse() : undefined;
}

describe('MediaService.uploadProductImage', () => {
  it.each([
    ['JPEG', JPEG_BYTES, 'image/jpeg', 'jpg'],
    ['PNG', PNG_BYTES, 'image/png', 'png'],
    ['WebP', WEBP_BYTES, 'image/webp', 'webp'],
  ])('stores a %s under a random name with its real type', async (_n, bytes, type, ext) => {
    const { service, put } = makeService();

    await expect(service.uploadProductImage(file(bytes))).resolves.toEqual({
      url: 'https://blob.test/x',
    });
    const [pathname, stored, contentType] = put.mock.calls[0] as [string, Buffer, string];
    expect(pathname).toMatch(UUID_NAME);
    expect(pathname.endsWith(`.${ext}`)).toBe(true);
    expect(stored).toBe(bytes);
    expect(contentType).toBe(type);
  });

  it('gives every upload a different name', async () => {
    const { service, put } = makeService();

    await service.uploadProductImage(file(PNG_BYTES));
    await service.uploadProductImage(file(PNG_BYTES));

    const names = (put.mock.calls as [string][]).map(([name]) => name);
    expect(names[0]).not.toBe(names[1]);
  });

  it('refuses a "jpg" that is really a PDF with 415, storing nothing', async () => {
    const { service, put } = makeService();

    const error: unknown = await service
      .uploadProductImage(file(PDF_BYTES))
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
    expect(responseOf(error)).toMatchObject({ code: ErrorCode.UNSUPPORTED_MEDIA_TYPE });
    expect(put).not.toHaveBeenCalled();
  });

  it.each([
    ['no file', undefined],
    ['an empty file', file(Buffer.alloc(0))],
  ])('answers 400 for %s', async (_name, upload) => {
    const { service } = makeService();

    const error: unknown = await service.uploadProductImage(upload).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(BadRequestException);
    expect(responseOf(error)).toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
      details: [{ path: 'file', message: 'fileRequired' }],
    });
  });

  it('answers 413 above 2 MB even if the interceptor limit were lifted', async () => {
    const { service, put } = makeService();
    const big = { buffer: JPEG_BYTES, size: PRODUCT_IMAGE_MAX_BYTES + 1 };

    const error: unknown = await service.uploadProductImage(big).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(PayloadTooLargeException);
    expect(responseOf(error)).toMatchObject({ code: ErrorCode.FILE_TOO_LARGE });
    expect(put).not.toHaveBeenCalled();
  });

  it('answers 503 UPLOADS_DISABLED when storage is not configured', async () => {
    const { service } = makeService(jest.fn().mockRejectedValue(new UploadsDisabledError()));

    const error: unknown = await service
      .uploadProductImage(file(PNG_BYTES))
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(responseOf(error)).toMatchObject({ code: ErrorCode.UPLOADS_DISABLED });
  });

  it('rethrows any other storage failure (the filter answers a generic 500)', async () => {
    const failure = new Error('blob down');
    const { service } = makeService(jest.fn().mockRejectedValue(failure));

    await expect(service.uploadProductImage(file(PNG_BYTES))).rejects.toBe(failure);
  });
});
