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
  // Auth merges the guest cart at sign-in and clears its cookie.
  exports: [CART_MERGE_SERVICE, CartCookies],
})
export class CartModule {}
