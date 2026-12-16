import { Module } from '@nestjs/common';

import { blobStorageProvider } from './blob-storage.provider';
import { MediaController } from './media.controller';
import { MediaService } from './media.service';

@Module({
  controllers: [MediaController],
  providers: [MediaService, blobStorageProvider],
})
export class MediaModule {}
