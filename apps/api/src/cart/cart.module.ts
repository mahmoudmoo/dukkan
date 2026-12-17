import { Module } from '@nestjs/common';

import { Clock } from '../common/time/clock';
import { CartCookies } from './cart-cookies';
import { CART_MERGE_SERVICE } from './cart-merge.service';
import { CartController } from './cart.controller';
import { CartRepository } from './cart.repository';
import { CartService } from './cart.service';

@Module({
  controllers: [CartController],
  providers: [
    CartRepository,
    CartService,
    CartCookies,
    Clock,
    { provide: CART_MERGE_SERVICE, useExisting: CartService },
  ],
  // Auth merges the guest cart at sign-in and clears its cookie; the assistant adds confirmed
  // proposals through CartService, so they follow the same rules as the cart's own endpoint.
  exports: [CART_MERGE_SERVICE, CartCookies, CartService],
})
export class CartModule {}
