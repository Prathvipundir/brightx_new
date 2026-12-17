import { Controller, Get, NotFoundException, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiPropertyOptional, ApiTags, IntersectionType } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import type { Prisma } from '@brightxstain/database';
import { StaffOnly } from '../common/auth/auth.decorators.js';
import {
  DateRangeQueryDto,
  paginate,
  PaginationQueryDto,
  skipTake,
} from '../common/dto/pagination.dto.js';
import { dateRange, parseSort, searchAny } from '../common/utils/query.js';
import { PrismaService } from '../prisma/prisma.service.js';

export class AuditLogQueryDto extends IntersectionType(PaginationQueryDto, DateRangeQueryDto) {
  /** Staff user id. */
  @IsOptional()
  @IsUUID()
  actorId?: string;

  /** Resource name, e.g. `products`, `orders`, `auth`. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  resource?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  resourceId?: string;

  /** Verb, e.g. `create`, `update`, `delete`, `login`. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  action?: string;

  @ApiPropertyOptional({ enum: ['STAFF', 'CUSTOMER', 'SYSTEM'] })
  @IsOptional()
  @IsIn(['STAFF', 'CUSTOMER', 'SYSTEM'])
  actorKind?: string;
}

@ApiTags('Audit logs')
@StaffOnly('audit-logs', 'view')
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({
    summary: 'List audit log entries',
    description: 'Sort fields: `createdAt`, `action`, `resource`, `actorName`. Search matches actor, label and resource id.',
  })
  async list(@Query() query: AuditLogQueryDto) {
    const where: Prisma.AuditLogWhereInput = {
      actorId: query.actorId,
      resource: query.resource,
      resourceId: query.resourceId,
      action: query.action,
      actorKind: query.actorKind,
      createdAt: dateRange(query.from, query.to),
      ...searchAny(query.q, ['actorName', 'label', 'resourceId']),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: parseSort(query.sort, ['createdAt', 'action', 'resource', 'actorName']),
        ...skipTake(query),
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one audit log entry' })
  @ApiOkResponse({ description: 'The entry, including the recorded changes.' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const entry = await this.prisma.auditLog.findUnique({ where: { id } });
    if (!entry) throw new NotFoundException('Audit log entry not found');
    return entry;
  }
}
