import { Module } from '@nestjs/common';
import { AddressesController, CustomersController, ProfileController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';

@Module({
  controllers: [CustomersController, ProfileController, AddressesController],
  providers: [CustomersService],
  exports: [CustomersService],
})
export class CustomersModule {}
