import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../common/dto/pagination.dto.js';

export class UpdateIntegrationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ enum: ['SANDBOX', 'LIVE'] })
  @IsOptional()
  @IsIn(['SANDBOX', 'LIVE'])
  mode?: 'SANDBOX' | 'LIVE';

  @ApiPropertyOptional({ description: 'Non-secret settings by field key.' })
  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;

  @ApiPropertyOptional({ description: 'Secret fields by key. Omit to keep, null to clear. Never returned.' })
  @IsOptional()
  @IsObject()
  secrets?: Record<string, string | null>;
}

export class RunOperationDto {
  @ApiPropertyOptional({ description: 'Operation input; empty to let the system build it (e.g. all open shipments).' })
  @IsOptional()
  @IsObject()
  input?: Record<string, unknown>;
}

export class IntegrationRunQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9-]{2,40}$/)
  key?: string;

  @ApiPropertyOptional({ enum: ['RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED'] })
  @IsOptional()
  @IsIn(['RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED'])
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  operation?: string;
}

export class IntegrationLogQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9-]{2,40}$/)
  key?: string;

  @ApiPropertyOptional({ enum: ['INFO', 'WARN', 'ERROR'] })
  @IsOptional()
  @IsIn(['INFO', 'WARN', 'ERROR'])
  level?: string;
}
