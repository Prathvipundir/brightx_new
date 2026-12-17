import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min } from 'class-validator';

export const PAYMENT_METHODS = ['UPI', 'CARD', 'NETBANKING', 'WALLET', 'COD'] as const;
export type CheckoutPaymentMethod = (typeof PAYMENT_METHODS)[number];

export class QuoteDto {
  @ApiPropertyOptional({ description: 'Saved address id (determines GST place of supply and serviceability)' })
  @IsOptional()
  @IsUUID()
  addressId?: string;

  @ApiPropertyOptional({ enum: PAYMENT_METHODS })
  @IsOptional()
  @IsIn(PAYMENT_METHODS)
  paymentMethod?: CheckoutPaymentMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  express?: boolean;

  @ApiPropertyOptional({ description: 'Loyalty points to redeem (capped by the programme rules)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  pointsToRedeem?: number;
}

export class PlaceOrderDto extends QuoteDto {
  @ApiProperty()
  @IsUUID()
  declare addressId: string;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS)
  declare paymentMethod: CheckoutPaymentMethod;

  @ApiPropertyOptional({ description: 'Billing address if different from shipping' })
  @IsOptional()
  @IsUUID()
  billingAddressId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiPropertyOptional({
    description: 'Grand total the customer saw (paise). If prices changed since, the order is refused so they can review.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  expectedTotal?: number;
}

export class ServiceabilityQueryDto {
  @ApiProperty({ example: '400001' })
  @Matches(/^[1-9]\d{5}$/, { message: 'Enter a valid 6-digit pincode' })
  pincode!: string;
}
