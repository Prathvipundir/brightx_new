import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { CmsController, CmsService } from './cms/cms.controller.js';
import { SeoController } from './seo/seo.controller.js';
import { SeoService } from './seo/seo.service.js';

/** CMS pages and blocks, SEO metadata, structured data, sitemap, robots, redirects, image ALT text. */
@Module({
  imports: [InventoryModule],
  controllers: [CmsController, SeoController],
  providers: [CmsService, SeoService],
  exports: [SeoService],
})
export class ContentModule {}
