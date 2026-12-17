import { Global, Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CommerceModule } from '../commerce/commerce.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { ChannelTransport } from './channel-transport.js';
import { IntegrationHooksService } from './hooks.service.js';
import { IntegrationsController } from './integrations.controller.js';
import { IntegrationsService } from './integrations.service.js';

/** Integration framework: settings, secrets, runs, logs, retries, and the notification transport. */
@Global()
@Module({
  providers: [IntegrationsService, ChannelTransport],
  exports: [IntegrationsService],
})
export class IntegrationsCoreModule {}

/** Wires integrations into commerce (gateway, tracking, ERP, accounting, analytics) and exposes the admin API and webhooks. */
@Module({
  imports: [CatalogModule, CommerceModule, InventoryModule],
  controllers: [IntegrationsController],
  providers: [IntegrationHooksService],
})
export class IntegrationsModule {}
