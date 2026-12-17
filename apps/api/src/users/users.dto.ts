import { ApiProperty, OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { UserStatus } from '@brightxstain/database';
import { PHONE_PATTERN } from '../auth/auth.dto.js';
import { PaginationQueryDto } from '../common/dto/pagination.dto.js';

const lowerTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class CreateStaffUserDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @Transform(lowerTrim)
  @IsEmail()
  email!: string;

  @IsOptional()
  @Matches(PHONE_PATTERN, { message: 'phone must be a valid phone number' })
  phone?: string;

  @IsUUID()
  roleId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  department?: string;

  /**
   * Initial password. Omit to generate a temporary one (returned once in the
   * response). The user is `INVITED` until their first sign-in.
   */
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password?: string;
}

export class UpdateStaffUserDto extends PartialType(OmitType(CreateStaffUserDto, ['password', 'email'])) {
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @IsOptional()
  @IsBoolean()
  twoFactorEnabled?: boolean;
}

export class StaffUserQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  roleId?: string;

  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}

export class CreateRoleDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  /** Module → allowed actions. Any write action implies `view`. */
  @ApiProperty({
    example: { products: ['view', 'create', 'edit'], orders: ['view'] },
    type: 'object',
    additionalProperties: { type: 'array', items: { type: 'string', enum: ['view', 'create', 'edit', 'delete'] } },
  })
  @IsObject()
  permissions!: Record<string, string[]>;
}

export class UpdateRoleDto extends PartialType(CreateRoleDto) {}
