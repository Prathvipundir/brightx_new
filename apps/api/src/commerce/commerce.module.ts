import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { LoyaltyModule } from '../loyalty/loyalty.module.js';
import { CartController, WishlistController } from './cart/cart.controller.js';
import { CartService } from './cart/cart.service.js';
import { CheckoutController } from './checkout/checkout.controller.js';
import { CheckoutService } from './checkout/checkout.service.js';
import { CouponsController } from './coupons/coupons.controller.js';
import { CouponsService } from './coupons/coupons.service.js';
import { InvoicesService } from './invoices/invoices.service.js';
import { JobsService } from './jobs.service.js';
import { MyOrdersController, OrdersController } from './orders/orders.controller.js';
import { OrdersService } from './orders/orders.service.js';
import { PaymentsController, RefundsController } from './payments/payments.controller.js';
import { PaymentsService } from './payments/payments.service.js';
import { PaymentGateway, paymentProviderFactory } from './payments/providers/provider.factory.js';
import { RefundsService } from './refunds/refunds.service.js';
import { MyReturnsController, ReturnsController } from './returns/returns.controller.js';
import { ReturnsService } from './returns/returns.service.js';
import { ShipmentsController } from './shipments/shipments.controller.js';
import { ShipmentsService } from './shipments/shipments.service.js';

/** Cart, checkout, orders, payments, shipments, returns, refunds, invoices. */
@Module({
  imports: [CatalogModule, InventoryModule, LoyaltyModule],
  controllers: [
    CartController,
    WishlistController,
    CouponsController,
    CheckoutController,
    MyOrdersController,
    OrdersController,
    PaymentsController,
    RefundsController,
    ShipmentsController,
    MyReturnsController,
    ReturnsController,
  ],
  providers: [
    ...paymentProviderFactory,
    CartService,
    CouponsService,
    CheckoutService,
    OrdersService,
    PaymentsService,
    RefundsService,
    InvoicesService,
    ShipmentsService,
    ReturnsService,
    JobsService,
  ],
  exports: [PaymentGateway, CartService, CouponsService, OrdersService, PaymentsService, ShipmentsService, JobsService, InvoicesService],
})
export class CommerceModule {}
