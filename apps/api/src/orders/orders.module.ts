import { Module } from '@nestjs/common';

import { Clock } from '../common/time/clock';
import { AdminOrdersController } from './admin-orders.controller';
import { CheckoutController } from './checkout.controller';
import { CheckoutService } from './checkout.service';
import { OrdersController } from './orders.controller';
import { OrdersRepository } from './orders.repository';
import { OrdersService } from './orders.service';
import { FakePaymentProvider } from './payment/fake-payment.provider';
import { PAYMENT_PROVIDER } from './payment/payment-provider';

@Module({
  controllers: [CheckoutController, OrdersController, AdminOrdersController],
  providers: [
    CheckoutService,
    OrdersService,
    OrdersRepository,
    Clock,
    // ADR 0004: test mode with the built-in fake card. Stripe would be another implementation.
    { provide: PAYMENT_PROVIDER, useClass: FakePaymentProvider },
  ],
})
export class OrdersModule {}
