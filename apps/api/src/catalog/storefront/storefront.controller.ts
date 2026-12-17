import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/auth/auth.decorators.js';
import { StorefrontProductQueryDto, SuggestQueryDto } from './storefront.dto.js';
import { StorefrontService } from './storefront.service.js';

@ApiTags('Catalog (public)')
@Public()
@Controller('catalog')
export class StorefrontController {
  constructor(private readonly storefront: StorefrontService) {}

  @Get('products')
  @ApiOperation({
    summary: 'Browse and search products',
    description: 'Filters combine with AND. Prices are paise and include active sale schedules. `sort`: featured, newest, price-asc, price-desc, rating, popular, name.',
  })
  products(@Query() query: StorefrontProductQueryDto) {
    return this.storefront.listProducts(query);
  }

  @Get('products/:slug')
  @ApiOperation({ summary: 'Product detail with variants, live availability and related products' })
  product(@Param('slug') slug: string) {
    return this.storefront.getProduct(slug);
  }

  @Get('facets')
  @ApiOperation({ summary: 'Filter options (brands, colours, sizes, price range) for a category or search' })
  facets(@Query() query: StorefrontProductQueryDto) {
    return this.storefront.facets(query);
  }

  @Get('suggest')
  @ApiOperation({ summary: 'Search-as-you-type: top products, categories and brands' })
  suggest(@Query() query: SuggestQueryDto) {
    return this.storefront.suggest(query.q);
  }

  @Get('categories')
  @ApiOperation({ summary: 'Active categories (flat, with parentId) and their subcategories' })
  categories() {
    return this.storefront.categories();
  }

  @Get('categories/:slug')
  @ApiOperation({ summary: 'One active category' })
  category(@Param('slug') slug: string) {
    return this.storefront.category(slug);
  }

  @Get('brands')
  @ApiOperation({ summary: 'Active brands with product counts' })
  brands() {
    return this.storefront.brands();
  }

  @Get('brands/:slug')
  @ApiOperation({ summary: 'One active brand' })
  brand(@Param('slug') slug: string) {
    return this.storefront.brand(slug);
  }
}
