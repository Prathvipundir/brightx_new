import { ApiProperty, ApiPropertyOptional, IntersectionType } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { DateRangeQueryDto, PaginationQueryDto } from '../../common/dto/pagination.dto.js';

export class PaymentQueryDto extends IntersectionType(PaginationQueryDto, DateRangeQueryDto) {
  @ApiPropertyOptional({ description: 'Comma-separated: PENDING, CAPTURED, FAILED, REFUNDED, PARTIALLY_REFUNDED' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ description: 'Comma-separated: razorpay, mock, cod' })
  @IsOptional()
  @IsString()
  provider?: string;

  @ApiPropertyOptional({ description: 'Comma-separated: UPI, CARD, NETBANKING, WALLET, COD' })
  @IsOptional()
  @IsString()
  method?: string;
}

const GATEWAY_ID = /^[A-Za-z0-9_]{6,100}$/;

export class ConfirmPaymentDto {
  @ApiProperty({ example: 'order_Nx1aB2cD3eF4gH' })
  @Matches(GATEWAY_ID)
  providerOrderId!: string;

  @ApiProperty({ example: 'pay_Nx1aB2cD3eF4gH' })
  @Matches(GATEWAY_ID)
  providerPaymentId!: string;

  @ApiProperty({ description: 'HMAC-SHA256 signature returned by the gateway checkout' })
  @Matches(/^[0-9a-f]{64}$/i, { message: 'signature must be a 64-character hex string' })
  signature!: string;
}

export class PaymentFailureDto {
  @ApiProperty()
  @Matches(GATEWAY_ID)
  providerOrderId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class SimulatePaymentDto {
  @ApiProperty()
  @Matches(GATEWAY_ID)
  providerOrderId!: string;

  @ApiProperty({ enum: ['success', 'failure'] })
  @IsIn(['success', 'failure'])
  outcome!: 'success' | 'failure';
}

export class MarkRefundProcessedDto {
  @ApiProperty({ description: 'Bank transfer UTR or other reference' })
  @IsString()
  @Length(4, 100)
  reference!: string;
}
