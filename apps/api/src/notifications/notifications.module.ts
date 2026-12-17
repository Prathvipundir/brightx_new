import { Global, Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService, NotificationTransportHolder } from './notifications.service.js';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationTransportHolder],
  exports: [NotificationsService, NotificationTransportHolder],
})
export class NotificationsModule {}
