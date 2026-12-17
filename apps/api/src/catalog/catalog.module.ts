import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { LoyaltyModule } from '../loyalty/loyalty.module.js';
import { GstController } from './gst/gst.controller.js';
import { PricingController } from './pricing/pricing.controller.js';
import { PricingService } from './pricing/pricing.service.js';
import { ProductsController } from './products/products.controller.js';
import { ProductsService } from './products/products.service.js';
import { ReviewsController, ReviewsService } from './reviews/reviews.controller.js';
import { StorefrontController } from './storefront/storefront.controller.js';
import { StorefrontService } from './storefront/storefront.service.js';
import {
  AttributesController,
  BrandsController,
  CategoriesController,
} from './taxonomy/taxonomy.controller.js';

@Module({
  imports: [InventoryModule, LoyaltyModule],
  controllers: [
    StorefrontController,
    ReviewsController,
    ProductsController,
    CategoriesController,
    BrandsController,
    AttributesController,
    PricingController,
    GstController,
  ],
  providers: [ProductsService, PricingService, StorefrontService, ReviewsService],
  exports: [PricingService, StorefrontService],
})
export class CatalogModule {}
