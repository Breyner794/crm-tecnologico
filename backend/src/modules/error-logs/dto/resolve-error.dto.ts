import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class ResolveErrorDto {
  @ApiProperty({ description: 'Qué se hizo para resolverlo' })
  @IsString()
  @MinLength(5, { message: 'Describe brevemente cómo se resolvió' })
  @MaxLength(2000)
  resolution: string;
}
