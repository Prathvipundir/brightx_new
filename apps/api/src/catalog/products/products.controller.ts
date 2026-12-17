import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditResource, CurrentUser, StaffOnly } from '../../common/auth/auth.decorators.js';
import type { AuthUser } from '../../common/auth/auth.types.js';
import {
  CreateProductDto,
  CreateVariantDto,
  ProductQueryDto,
  UpdateProductDto,
  UpdateVariantDto,
} from './products.dto.js';
import { ProductsService } from './products.service.js';

@ApiTags('Products')
@AuditResource('products')
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @StaffOnly('products', 'view')
  @Get()
  @ApiOperation({
    summary: 'List products (all statuses) with stock totals',
    description: 'Sort fields: `name`, `createdAt`, `updatedAt`, `priceMin`, `ratingAvg`, `reviewCount`. Search: name, SKU, variant SKU.',
  })
  list(@Query() query: ProductQueryDto) {
    return this.products.list(query);
  }

  @StaffOnly('products', 'view')
  @Get(':id')
  @ApiOperation({ summary: 'Get a product with variants, stock per warehouse, images and attributes' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.products.get(id);
  }

  @StaffOnly('products', 'create')
  @Post()
  @ApiOperation({ summary: 'Create a product with its variants and images (one transaction)' })
  create(@Body() dto: CreateProductDto, @CurrentUser() user: AuthUser) {
    return this.products.create(dto, user);
  }

  @StaffOnly('products', 'edit')
  @Patch(':id')
  @ApiOperation({ summary: 'Update a product. `images` and `attributes` replace the existing lists.' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProductDto) {
    return this.products.update(id, dto);
  }

  @StaffOnly('products', 'delete')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete a product with no orders and no stock (otherwise archive it)' })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.products.remove(id);
  }

  @StaffOnly('products', 'create')
  @Post(':id/variants')
  @ApiOperation({ summary: 'Add a variant' })
  addVariant(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateVariantDto) {
    return this.products.addVariant(id, dto);
  }

  @StaffOnly('products', 'edit')
  @Patch(':id/variants/:variantId')
  @ApiOperation({ summary: 'Update a variant. Price/MRP changes are recorded in the price history.' })
  updateVariant(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: UpdateVariantDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.products.updateVariant(id, variantId, dto, user);
  }

  @StaffOnly('products', 'delete')
  @Delete(':id/variants/:variantId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete a variant with no orders and no stock' })
  async removeVariant(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ): Promise<void> {
    await this.products.removeVariant(id, variantId);
  }
}
