import {
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';

import {
  ACCESS_TOKEN_COOKIE,
  PRODUCT_IMAGE_MAX_BYTES,
  type UploadedImage,
  UploadedImageSchema,
} from '@dukkan/shared';

import { Roles } from '../auth/decorators/roles.decorator';
import { MediaService, type UploadedFile as UploadedImageFile } from './media.service';

/** The multipart field that carries the image. */
export const PRODUCT_IMAGE_FIELD = 'file';

/**
 * Admin-only uploads. Multer (no `dest`/`storage`: memory storage) keeps the file in memory and stops reading at 2 MB + 1 byte, so an
 * oversized upload costs at most that much memory before the 413 (denial of service).
 */
@ApiTags('admin')
@ApiCookieAuth(ACCESS_TOKEN_COOKIE)
@Roles('ADMIN')
@Controller('admin/uploads')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post('product-image')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor(PRODUCT_IMAGE_FIELD, {
      limits: { fileSize: PRODUCT_IMAGE_MAX_BYTES, files: 1, fields: 0, parts: 1 },
    }),
  )
  @ApiOperation({ summary: 'Upload a product photo (JPEG, PNG or WebP, at most 2 MB)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: [PRODUCT_IMAGE_FIELD],
      properties: { [PRODUCT_IMAGE_FIELD]: { type: 'string', format: 'binary' } },
    },
  })
  @ApiCreatedResponse({ schema: z.toJSONSchema(UploadedImageSchema) as Record<string, unknown> })
  uploadProductImage(@UploadedFile() file: UploadedImageFile | undefined): Promise<UploadedImage> {
    return this.media.uploadProductImage(file);
  }
}
