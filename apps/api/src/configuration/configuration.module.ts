import { Global, Module } from '@nestjs/common';
import { ConfigurationController } from './configuration.controller.js';
import { SettingsService } from './settings.service.js';

@Global()
@Module({
  controllers: [ConfigurationController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class ConfigurationModule {}
