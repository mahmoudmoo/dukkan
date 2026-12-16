import { randomUUID } from 'node:crypto';

import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { ErrorCode, PRODUCT_IMAGE_MAX_BYTES, type UploadedImage } from '@dukkan/shared';

import { BlobStorage, UploadsDisabledError } from './blob-storage';
import { detectImageType } from './image-signature';

/** The parts of a Multer file the upload needs (memory storage keeps the bytes in `buffer`). */
export interface UploadedFile {
  buffer: Buffer;
  size: number;
}

/** Admin image uploads (`POST /admin/uploads/product-image`). */
@Injectable()
export class MediaService {
  constructor(private readonly storage: BlobStorage) {}

  /**
   * Stores a product photo and returns its public URL. The stored name is random
   * (`products/<uuid>.<ext>`): the client's file name never reaches storage, so it cannot pick a
   * path, overwrite another product's image or smuggle a misleading extension.
   *
   * @throws BadRequestException `VALIDATION_ERROR` when no file was sent.
   * @throws PayloadTooLargeException `FILE_TOO_LARGE` above 2 MB (Multer stops earlier; this is
   * the second line of defense if the interceptor's limit is ever changed).
   * @throws HttpException 415 `UNSUPPORTED_MEDIA_TYPE` unless the bytes are JPEG, PNG or WebP.
   * @throws ServiceUnavailableException `UPLOADS_DISABLED` when storage is not configured.
   */
  async uploadProductImage(file: UploadedFile | undefined): Promise<UploadedImage> {
    if (!file || file.size === 0) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Invalid request',
        details: [{ path: 'file', message: 'fileRequired' }],
      });
    }
    if (file.size > PRODUCT_IMAGE_MAX_BYTES) {
      throw new PayloadTooLargeException({
        code: ErrorCode.FILE_TOO_LARGE,
        message: 'The image is larger than 2 MB.',
      });
    }
    const type = detectImageType(file.buffer);
    if (!type) {
      throw new HttpException(
        {
          code: ErrorCode.UNSUPPORTED_MEDIA_TYPE,
          message: 'Only JPEG, PNG and WebP images can be uploaded.',
        },
        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
      );
    }
    try {
      return await this.storage.put(
        `products/${randomUUID()}.${type.extension}`,
        file.buffer,
        type.contentType,
      );
    } catch (error) {
      if (error instanceof UploadsDisabledError) {
        throw new ServiceUnavailableException({
          code: ErrorCode.UPLOADS_DISABLED,
          message: 'Image uploads are not configured on this server.',
        });
      }
      throw error;
    }
  }
}
