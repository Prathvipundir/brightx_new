import { Body, Controller, Get, Param, ParseEnumPipe, Patch, Req } from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuditService, diff } from '../audit/audit.service.js';
import { CurrentUser, Public, SkipAudit, StaffOnly } from '../common/auth/auth.decorators.js';
import type { AuthUser } from '../common/auth/auth.types.js';
import { publicSettings, SETTINGS_GROUPS, type SettingsGroup } from './settings.schema.js';
import { SettingsService } from './settings.service.js';

@ApiTags('Configuration')
@Controller('config')
export class ConfigurationController {
  constructor(
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  @Public()
  @Get('public')
  @ApiOperation({
    summary: 'Storefront configuration',
    description: 'Store contact details, checkout fees and thresholds (paise), loyalty and return rules.',
  })
  async getPublic() {
    return publicSettings(await this.settings.getAll());
  }

  @StaffOnly('settings', 'view')
  @Get()
  @ApiOperation({ summary: 'All configuration groups with defaults applied' })
  getAll() {
    return this.settings.getAll();
  }

  @StaffOnly('settings', 'edit')
  @SkipAudit()
  @Patch(':group')
  @ApiParam({ name: 'group', enum: SETTINGS_GROUPS })
  @ApiBody({
    description: 'Partial update of one group, e.g. `{ "codEnabled": false }` for `checkout`.',
    schema: { type: 'object', additionalProperties: true },
  })
  @ApiOkResponse({ description: 'The full group after the update.' })
  @ApiOperation({ summary: 'Update one configuration group' })
  async update(
    @Param('group', new ParseEnumPipe(SETTINGS_GROUPS)) group: SettingsGroup,
    @Body() body: Record<string, unknown>,
    @CurrentUser() user: AuthUser,
    @Req() request: Request & { id?: string },
  ) {
    const { before, after } = await this.settings.update(group, body);
    await this.audit.record({
      actor: user,
      action: 'update',
      resource: 'settings',
      resourceId: group,
      label: `Settings: ${group}`,
      changes: diff(before, after),
      ip: request.ip,
      requestId: request.id,
    });
    return after;
  }
}
