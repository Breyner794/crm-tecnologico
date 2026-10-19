import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { WarrantyStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

import { PaginationDto } from '../../../common/dto/pagination.dto';

export class ClaimWarrantyDto {
  @ApiProperty({ description: 'Qué reclama el cliente y cómo se atendió' })
  @IsString()
  @MinLength(10, { message: 'Describe el reclamo con al menos 10 caracteres' })
  @MaxLength(2000)
  note: string;
}

export class VoidWarrantyDto {
  @ApiProperty({
    description: 'Motivo de la anulación: mal uso, sello roto, daño por líquido…',
  })
  @IsString()
  @MinLength(10, { message: 'Explica por qué se anula la garantía' })
  @MaxLength(1000)
  reason: string;
}

export class QueryWarrantiesDto extends PaginationDto {
  @ApiPropertyOptional({ enum: WarrantyStatus })
  @IsOptional()
  @IsEnum(WarrantyStatus)
  status?: WarrantyStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  customerId?: string;

  @ApiPropertyOptional({ description: 'Solo garantías vigentes hoy' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  onlyActive?: boolean;

  @ApiPropertyOptional({ description: 'Garantías que vencen en los próximos N días' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  expiringInDays?: number;
}
