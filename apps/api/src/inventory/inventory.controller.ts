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
import {
  AuditAction,
  AuditResource,
  CurrentUser,
  StaffOnly,
} from '../common/auth/auth.decorators.js';
import type { AuthUser } from '../common/auth/auth.types.js';
import { paginate, PaginationQueryDto, skipTake } from '../common/dto/pagination.dto.js';
import { dateRange, parseSort, searchAny } from '../common/utils/query.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  AdjustStockDto,
  CreateWarehouseDto,
  InventoryQueryDto,
  MovementQueryDto,
  TransferStockDto,
  UpdateInventoryItemDto,
  UpdateWarehouseDto,
} from './inventory.dto.js';
import { StockService } from './stock.service.js';

const ITEM_INCLUDE = {
  warehouse: { select: { id: true, code: true, name: true } },
  variant: {
    select: {
      id: true,
      sku: true,
      title: true,
      cost: true,
      product: { select: { id: true, name: true, slug: true, images: { take: 1, orderBy: { position: 'asc' } } } },
    },
  },
} satisfies Prisma.InventoryItemInclude;

@ApiTags('Inventory')
@AuditResource('inventory')
@Controller('inventory')
export class InventoryController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
  ) {}

  @StaffOnly('inventory', 'view')
  @Get()
  @ApiOperation({
    summary: 'Stock levels per variant and warehouse',
    description: 'Each row includes `available` (on hand - reserved). Sort fields: `onHand`, `reserved`, `updatedAt`, `variant.sku`.',
  })
  async list(@Query() query: InventoryQueryDto) {
    let lowStockIds: string[] | undefined;
    if (query.lowStock) {
      const rows = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM inventory_items WHERE on_hand - reserved <= reorder_point`;
      lowStockIds = rows.map((row) => row.id);
    }
    const where: Prisma.InventoryItemWhereInput = {
      id: lowStockIds ? { in: lowStockIds } : undefined,
      warehouseId: query.warehouseId,
      variantId: query.variantId,
      variant: {
        productId: query.productId,
        ...searchAny(query.q, ['sku', 'title', 'product.name']),
      },
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.inventoryItem.findMany({
        where,
        include: ITEM_INCLUDE,
        orderBy: parseSort(query.sort, ['onHand', 'reserved', 'updatedAt', 'variant.sku'], 'variant.sku'),
        ...skipTake(query),
      }),
      this.prisma.inventoryItem.count({ where }),
    ]);
    const data = rows.map((row) => ({
      ...row,
      available: row.onHand - row.reserved,
      lowStock: row.onHand - row.reserved <= row.reorderPoint,
    }));
    return paginate(data, total, query);
  }

  @StaffOnly('inventory', 'view')
  @Get('summary')
  @ApiOperation({ summary: 'Totals: units, value at cost, low-stock and out-of-stock counts' })
  async summary() {
    const [row] = await this.prisma.$queryRaw<
      { units: number; reserved: number; value: number; low: number; out: number }[]
    >`
      SELECT COALESCE(SUM(i.on_hand), 0)::int AS units,
             COALESCE(SUM(i.reserved), 0)::int AS reserved,
             COALESCE(SUM(i.on_hand::bigint * v.cost), 0)::float8 AS value,
             COUNT(*) FILTER (WHERE i.on_hand - i.reserved <= i.reorder_point AND i.on_hand - i.reserved > 0)::int AS low,
             COUNT(*) FILTER (WHERE i.on_hand - i.reserved <= 0)::int AS out
      FROM inventory_items i JOIN product_variants v ON v.id = i.variant_id`;
    return {
      units: row?.units ?? 0,
      reserved: row?.reserved ?? 0,
      valueAtCost: Math.round(row?.value ?? 0),
      lowStockRows: row?.low ?? 0,
      outOfStockRows: row?.out ?? 0,
    };
  }

  @StaffOnly('inventory', 'edit')
  @Patch(':id')
  @ApiOperation({ summary: 'Update reorder point, reorder quantity or bin location' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateInventoryItemDto) {
    return this.prisma.inventoryItem.update({ where: { id }, data: dto, include: ITEM_INCLUDE });
  }

  @StaffOnly('inventory', 'create')
  @AuditAction('adjust-stock')
  @Post('adjustments')
  @ApiOperation({ summary: 'Receive stock or correct on-hand quantity (writes a movement)' })
  async adjust(@Body() dto: AdjustStockDto, @CurrentUser() user: AuthUser) {
    const type = dto.type ?? 'ADJUSTMENT';
    if (type === 'RECEIPT' && dto.quantity < 0) {
      throw new BadRequestException('A receipt must add stock');
    }
    const item = await this.prisma.$transaction((tx) =>
      this.stock.adjust(tx, {
        variantId: dto.variantId,
        warehouseId: dto.warehouseId,
        delta: dto.quantity,
        type,
        reference: dto.reference,
        note: dto.reason,
        actor: user,
      }),
    );
    if (dto.quantity < 0) void this.stock.alertLowStock([dto.variantId]);
    return item;
  }

  @StaffOnly('inventory', 'create')
  @AuditAction('transfer-stock')
  @Post('transfers')
  @ApiOperation({ summary: 'Move stock between warehouses (two ledger entries, one transaction)' })
  async transfer(@Body() dto: TransferStockDto, @CurrentUser() user: AuthUser) {
    if (dto.fromWarehouseId === dto.toWarehouseId) {
      throw new BadRequestException('Choose two different warehouses');
    }
    const reference = `TRF-${Date.now().toString(36).toUpperCase()}`;
    return this.prisma.$transaction(async (tx) => {
      const from = await this.stock.adjust(tx, {
        variantId: dto.variantId,
        warehouseId: dto.fromWarehouseId,
        delta: -dto.quantity,
        type: 'TRANSFER_OUT',
        reference,
        note: dto.note,
        actor: user,
      });
      const to = await this.stock.adjust(tx, {
        variantId: dto.variantId,
        warehouseId: dto.toWarehouseId,
        delta: dto.quantity,
        type: 'TRANSFER_IN',
        reference,
        note: dto.note,
        actor: user,
      });
      return { reference, from, to };
    });
  }

  @StaffOnly('inventory', 'view')
  @Get('movements')
  @ApiOperation({ summary: 'Stock movement ledger', description: 'Sort fields: `createdAt`, `quantity`.' })
  async movements(@Query() query: MovementQueryDto) {
    const where: Prisma.StockMovementWhereInput = {
      variantId: query.variantId,
      warehouseId: query.warehouseId,
      type: query.type,
      reference: query.reference,
      createdAt: dateRange(query.from, query.to),
      ...(query.q?.trim()
        ? {
            OR: [
              { reference: { contains: query.q, mode: 'insensitive' } },
              { variant: { sku: { contains: query.q, mode: 'insensitive' } } },
              { variant: { product: { name: { contains: query.q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.stockMovement.findMany({
        where,
        include: {
          warehouse: { select: { id: true, code: true, name: true } },
          variant: { select: { id: true, sku: true, title: true, product: { select: { id: true, name: true } } } },
        },
        orderBy: parseSort(query.sort, ['createdAt', 'quantity']),
        ...skipTake(query),
      }),
      this.prisma.stockMovement.count({ where }),
    ]);
    return paginate(data, total, query);
  }
}

@ApiTags('Warehouses')
@AuditResource('warehouses')
@Controller('warehouses')
export class WarehousesController {
  constructor(private readonly prisma: PrismaService) {}

  @StaffOnly('warehouses', 'view')
  @Get()
  @ApiOperation({ summary: 'List warehouses with stock totals', description: 'Sort fields: `priority`, `name`, `code`, `createdAt`.' })
  async list(@Query() query: PaginationQueryDto) {
    const where: Prisma.WarehouseWhereInput = searchAny(query.q, ['name', 'code', 'city']) ?? {};
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.warehouse.findMany({
        where,
        orderBy: parseSort(query.sort, ['priority', 'name', 'code', 'createdAt'], 'priority'),
        ...skipTake(query),
      }),
      this.prisma.warehouse.count({ where }),
    ]);
    const totals = await this.prisma.inventoryItem.groupBy({
      by: ['warehouseId'],
      where: { warehouseId: { in: rows.map((row) => row.id) } },
      _sum: { onHand: true, reserved: true },
      _count: true,
    });
    const byId = new Map(totals.map((t) => [t.warehouseId, t]));
    const data = rows.map((row) => ({
      ...row,
      units: byId.get(row.id)?._sum.onHand ?? 0,
      reserved: byId.get(row.id)?._sum.reserved ?? 0,
      skus: byId.get(row.id)?._count ?? 0,
    }));
    return paginate(data, total, query);
  }

  @StaffOnly('warehouses', 'view')
  @Get(':id')
  @ApiOperation({ summary: 'Get a warehouse' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const warehouse = await this.prisma.warehouse.findUnique({ where: { id } });
    if (!warehouse) throw new NotFoundException('Warehouse not found');
    return warehouse;
  }

  @StaffOnly('warehouses', 'create')
  @Post()
  @ApiOperation({ summary: 'Create a warehouse' })
  create(@Body() dto: CreateWarehouseDto) {
    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) await tx.warehouse.updateMany({ data: { isDefault: false } });
      return tx.warehouse.create({ data: dto });
    });
  }

  @StaffOnly('warehouses', 'edit')
  @Patch(':id')
  @ApiOperation({ summary: 'Update a warehouse' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWarehouseDto) {
    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) await tx.warehouse.updateMany({ where: { id: { not: id } }, data: { isDefault: false } });
      return tx.warehouse.update({ where: { id }, data: dto });
    });
  }

  @StaffOnly('warehouses', 'delete')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiOperation({ summary: 'Delete an empty warehouse (no stock or history)' })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    const [stock, history] = await Promise.all([
      this.prisma.inventoryItem.aggregate({ where: { warehouseId: id }, _sum: { onHand: true } }),
      this.prisma.stockMovement.count({ where: { warehouseId: id } }),
    ]);
    if ((stock._sum.onHand ?? 0) > 0 || history > 0) {
      throw new ConflictException('This warehouse has stock or history. Deactivate it instead.');
    }
    await this.prisma.$transaction([
      this.prisma.inventoryItem.deleteMany({ where: { warehouseId: id } }),
      this.prisma.warehouse.delete({ where: { id } }),
    ]);
  }
}
