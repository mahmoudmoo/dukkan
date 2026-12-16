import { MediaController } from './media.controller';

import type { MediaService } from './media.service';

describe('MediaController', () => {
  it('hands the uploaded file to the service', async () => {
    const uploadProductImage = jest.fn().mockResolvedValue({ url: '/uploads/products/a.png' });
    const controller = new MediaController({ uploadProductImage } as unknown as MediaService);
    const file = { buffer: Buffer.from('x'), size: 1 };

    await expect(controller.uploadProductImage(file)).resolves.toEqual({
      url: '/uploads/products/a.png',
    });
    expect(uploadProductImage).toHaveBeenCalledWith(file);
  });
});
