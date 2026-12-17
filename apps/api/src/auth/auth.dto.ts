import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const lowerTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const PHONE_PATTERN = /^\+?[0-9 ()-]{7,20}$/;

export class RegisterDto {
  @ApiProperty({ example: 'Ananya Kapoor' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: 'ananya@example.com' })
  @Transform(lowerTrim)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  /** At least 8 characters with a letter and a number. */
  @ApiProperty({ example: 'correct-horse-42' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(/[A-Za-z]/, { message: 'password must contain a letter' })
  @Matches(/[0-9]/, { message: 'password must contain a number' })
  password!: string;

  @ApiPropertyOptional({ example: '+91 98200 45123' })
  @IsOptional()
  @Transform(trim)
  @Matches(PHONE_PATTERN, { message: 'phone must be a valid phone number' })
  phone?: string;

  @IsOptional()
  @IsBoolean()
  newsletterOptIn?: boolean;

  /** A friend's referral code. */
  @ApiPropertyOptional({ example: 'ANANYA7K2' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Matches(/^[A-Z0-9]{4,16}$/, { message: 'referralCode is not valid' })
  referralCode?: string;
}

export class LoginDto {
  @ApiProperty({ example: 'ananya.kapoor@example.com' })
  @Transform(lowerTrim)
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'nova2026' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}

export class RefreshDto {
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  refreshToken!: string;
}

export class ChangePasswordDto {
  @IsString()
  @MaxLength(128)
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(/[A-Za-z]/, { message: 'newPassword must contain a letter' })
  @Matches(/[0-9]/, { message: 'newPassword must contain a number' })
  newPassword!: string;
}

export class SessionUserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty({ enum: ['STAFF', 'CUSTOMER'] })
  kind!: 'STAFF' | 'CUSTOMER';
  email!: string;
  name!: string;
  @ApiPropertyOptional({ format: 'uuid' })
  customerId?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  roleId?: string;
  @ApiPropertyOptional({ example: 'Super admin' })
  roleName?: string;
  /** Staff only: module → allowed actions. */
  @ApiPropertyOptional({ example: { products: ['view', 'edit'] } })
  permissions?: Record<string, string[]>;
}

export class AuthSessionDto {
  /** Bearer token for the Authorization header. */
  accessToken!: string;
  /** Opaque token for POST /auth/refresh. Single use: each refresh returns a new one. */
  refreshToken!: string;
  /** Access token lifetime in seconds. */
  expiresIn!: number;
  @ApiProperty({ type: SessionUserDto })
  user!: SessionUserDto;
}
