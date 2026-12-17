import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Prisma } from '@brightxstain/database';
import { AuditResource, StaffOnly } from '../../common/auth/auth.decorators.js';
import { paginate, PaginationQueryDto, skipTake } from '../../common/dto/pagination.dto.js';
import { parseSort, searchAny } from '../../common/utils/query.js';
import { uniqueSlug } from '../../common/utils/slug.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  BrandQueryDto,
  CategoryQueryDto,
  CreateAttributeDto,
  CreateBrandDto,
  CreateCategoryDto,
  UpdateAttributeDto,
  UpdateBrandDto,
  UpdateCategoryDto,
} from './taxonomy.dto.js';

/* ========================================================================= */
/* Categories                                                                 */
/* ========================================================================= */

@ApiTags('Categories')
@AuditResource('categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly prisma: PrismaService) {}

  @StaffOnly('categories', 'view')
  @Get()
  @ApiOperation({ summary: 'List categories with product counts', description: 'Sort fields: `sortOrder`, `name`, `createdAt`. `parentId=root` lists top-level categories.' })
  async list(@Query() query: CategoryQueryDto) {
    const where: Prisma.CategoryWhereInput = {
      status: query.status,
      parentId: query.parentId === 'root' ? null : query.parentId,
      ...searchAny(query.q, ['name', 'slug']),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.category.findMany({
        where,
        include: { _count: { select: { products: true, children: true } }, parent: { select: { id: true, name: true } } },
        orderBy: parseSort(query.sort, ['sortOrder', 'name', 'createdAt'], 'sortOrder'),
        ...skipTake(query),
      }),
      this.prisma.category.count({ where }),
    ]);
    const data = rows.map(({ _count, ...row }) => ({ ...row, productCount: _count.products, childCount: _count.children }));
    return paginate(data, total, query);
  }

  @StaffOnly('categories', 'view')
  @Get(':id')
  @ApiOperation({ summary: 'Get a category with its attributes' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      include: { parent: true, children: true, attributes: true },
    });
    if (!category) throw new NotFoundException('Category not found');
    return category;
  }

  @StaffOnly('categories', 'create')
  @Post()
  @ApiOperation({ summary: 'Create a category' })
  async create(@Body() dto: CreateCategoryDto) {
    if (dto.parentId) await this.assertExists(dto.parentId);
    const slug = dto.slug ?? (await uniqueSlug(dto.name, (s) => this.slugTaken(s)));
    return this.prisma.category.create({ data: { ...dto, slug } });
  }

  @StaffOnly('categories', 'edit')
  @Patch(':id')
  @ApiOperation({ summary: 'Update a category' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCategoryDto) {
    await this.assertExists(id);
    if (dto.parentId) await this.assertNoCycle(id, dto.parentId);
    return this.prisma.category.update({ where: { id }, data: dto });
  }

  @StaffOnly('categories', 'delete')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete an empty category (no products or subcategories)' })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const [products, children] = await Promise.all([
      this.prisma.product.count({ where: { categoryId: id } }),
      this.prisma.category.count({ where: { parentId: id } }),
    ]);
    if (products || children) {
      throw new ConflictException(`This category has ${products} products and ${children} subcategories`);
    }
    await this.prisma.category.delete({ where: { id } });
  }

  private async slugTaken(slug: string) {
    return (await this.prisma.category.count({ where: { slug } })) > 0;
  }

  private async assertExists(id: string) {
    if (!(await this.prisma.category.findUnique({ where: { id }, select: { id: true } }))) {
      throw new NotFoundException('Category not found');
    }
  }

  /** A category cannot become its own ancestor. */
  private async assertNoCycle(id: string, parentId: string) {
    let current: string | null = parentId;
    for (let depth = 0; current && depth < 50; depth += 1) {
      if (current === id) throw new BadRequestException('A category cannot be moved under itself');
      const parent: { parentId: string | null } | null = await this.prisma.category.findUnique({
        where: { id: current },
        select: { parentId: true },
      });
      if (!parent) throw new NotFoundException('Parent category not found');
      current = parent.parentId;
    }
  }
}

/* ========================================================================= */
/* Brands                                                                     */
/* ========================================================================= */

@ApiTags('Brands')
@AuditResource('brands')
@Controller('brands')
export class BrandsController {
  constructor(private readonly prisma: PrismaService) {}

  @StaffOnly('brands', 'view')
  @Get()
  @ApiOperation({ summary: 'List brands with product counts', description: 'Sort fields: `name`, `createdAt`, `foundedYear`.' })
  async list(@Query() query: BrandQueryDto) {
    const where: Prisma.BrandWhereInput = {
      status: query.status,
      featured: query.featured,
      ...searchAny(query.q, ['name', 'slug', 'country']),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.brand.findMany({
        where,
        include: { _count: { select: { products: true } } },
        orderBy: parseSort(query.sort, ['name', 'createdAt', 'foundedYear'], 'name'),
        ...skipTake(query),
      }),
      this.prisma.brand.count({ where }),
    ]);
    return paginate(rows.map(({ _count, ...row }) => ({ ...row, productCount: _count.products })), total, query);
  }

  @StaffOnly('brands', 'view')
  @Get(':id')
  @ApiOperation({ summary: 'Get a brand' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const brand = await this.prisma.brand.findUnique({ where: { id } });
    if (!brand) throw new NotFoundException('Brand not found');
    return brand;
  }

  @StaffOnly('brands', 'create')
  @Post()
  @ApiOperation({ summary: 'Create a brand' })
  async create(@Body() dto: CreateBrandDto) {
    const slug =
      dto.slug ?? (await uniqueSlug(dto.name, async (s) => (await this.prisma.brand.count({ where: { slug: s } })) > 0));
    return this.prisma.brand.create({ data: { ...dto, slug } });
  }

  @StaffOnly('brands', 'edit')
  @Patch(':id')
  @ApiOperation({ summary: 'Update a brand' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBrandDto) {
    return this.prisma.brand.update({ where: { id }, data: dto });
  }

  @StaffOnly('brands', 'delete')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete a brand with no products' })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const products = await this.prisma.product.count({ where: { brandId: id } });
    if (products) throw new ConflictException(`${products} products belong to this brand`);
    await this.prisma.brand.delete({ where: { id } });
  }
}

/* ========================================================================= */
/* Attributes                                                                 */
/* ========================================================================= */

@ApiTags('Attributes')
@AuditResource('attributes')
@Controller('attributes')
export class AttributesController {
  constructor(private readonly prisma: PrismaService) {}

  @StaffOnly('attributes', 'view')
  @Get()
  @ApiOperation({ summary: 'List attributes', description: 'Sort fields: `name`, `code`, `createdAt`.' })
  async list(@Query() query: PaginationQueryDto) {
    const where: Prisma.AttributeWhereInput = searchAny(query.q, ['name', 'code']) ?? {};
    const [data, total] = await this.prisma.$transaction([
      this.prisma.attribute.findMany({
        where,
        include: { categories: { select: { id: true, name: true } } },
        orderBy: parseSort(query.sort, ['name', 'code', 'createdAt'], 'name'),
        ...skipTake(query),
      }),
      this.prisma.attribute.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  @StaffOnly('attributes', 'view')
  @Get(':id')
  @ApiOperation({ summary: 'Get an attribute' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const attribute = await this.prisma.attribute.findUnique({ where: { id }, include: { categories: true } });
    if (!attribute) throw new NotFoundException('Attribute not found');
    return attribute;
  }

  @StaffOnly('attributes', 'create')
  @Post()
  @ApiOperation({ summary: 'Create an attribute' })
  create(@Body() { categoryIds, ...dto }: CreateAttributeDto) {
    return this.prisma.attribute.create({
      data: { ...dto, categories: categoryIds ? { connect: categoryIds.map((id) => ({ id })) } : undefined },
      include: { categories: { select: { id: true, name: true } } },
    });
  }

  @StaffOnly('attributes', 'edit')
  @Patch(':id')
  @ApiOperation({ summary: 'Update an attribute (categoryIds replaces the list)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() { categoryIds, ...dto }: UpdateAttributeDto) {
    return this.prisma.attribute.update({
      where: { id },
      data: { ...dto, categories: categoryIds ? { set: categoryIds.map((cid) => ({ id: cid })) } : undefined },
      include: { categories: { select: { id: true, name: true } } },
    });
  }

  @StaffOnly('attributes', 'delete')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete an attribute and its product values' })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.prisma.attribute.delete({ where: { id } });
  }
}
