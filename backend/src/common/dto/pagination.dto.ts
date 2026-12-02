import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** Parámetros de paginación y orden compartidos por todos los listados. */
export class PaginationDto {
  @ApiPropertyOptional({ default: 1, description: 'Página solicitada (desde 1)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page debe ser un número entero' })
  @Min(1, { message: 'page debe ser 1 o mayor' })
  page: number = 1;

  @ApiPropertyOptional({ default: 25, maximum: 200, description: 'Registros por página' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un número entero' })
  @Min(1)
  @Max(200, { message: 'El máximo por página es 200' })
  limit: number = 25;

  @ApiPropertyOptional({ description: 'Texto a buscar' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  search?: string;

  @ApiPropertyOptional({ description: 'Campo por el cual ordenar' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  sortBy?: string;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'], { message: "sortOrder debe ser 'asc' o 'desc'" })
  sortOrder: 'asc' | 'desc' = 'desc';

  get skip(): number {
    return (this.page - 1) * this.limit;
  }

  get take(): number {
    return this.limit;
  }

  /**
   * Construye el `orderBy` de Prisma validando el campo contra una lista
   * blanca. Sin esta comprobación, un `sortBy` arbitrario provocaría un
   * error del motor con cada petición mal formada.
   */
  buildOrderBy<T extends string>(
    allowed: readonly T[],
    fallback: T,
  ): Record<string, 'asc' | 'desc'> {
    const campo =
      this.sortBy && (allowed as readonly string[]).includes(this.sortBy)
        ? this.sortBy
        : fallback;
    return { [campo]: this.sortOrder };
  }
}

/** Envoltura estándar de los listados. */
export class PaginatedResult<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };

  constructor(data: T[], total: number, page: number, limit: number) {
    const totalPages = limit > 0 ? Math.ceil(total / limit) : 0;
    this.data = data;
    this.meta = {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    };
  }
}

/** Rango de fechas para reportes y filtros por período. */
export class DateRangeDto {
  @ApiPropertyOptional({ description: 'Fecha inicial en formato ISO (incluida)' })
  @IsOptional()
  @IsString()
  from?: string;

  @ApiPropertyOptional({ description: 'Fecha final en formato ISO (incluida)' })
  @IsOptional()
  @IsString()
  to?: string;
}
