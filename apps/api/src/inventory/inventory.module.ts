import { Module } from '@nestjs/common';
import { InventoryController, WarehousesController } from './inventory.controller.js';
import { StockService } from './stock.service.js';

@Module({
  controllers: [InventoryController, WarehousesController],
  providers: [StockService],
  exports: [StockService],
})
export class InventoryModule {}
