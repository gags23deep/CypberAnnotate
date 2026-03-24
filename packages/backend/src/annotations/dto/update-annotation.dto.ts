import { IsString, IsOptional, MaxLength, IsArray, IsUUID } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateAnnotationDto {
  @ApiPropertyOptional({ description: 'Updated rich text body' })
  @IsOptional()
  @IsString()
  @MaxLength(50000)
  body?: string;

  @ApiPropertyOptional({ description: 'Updated plain text' })
  @IsOptional()
  @IsString()
  bodyPlain?: string;

  @ApiPropertyOptional({ description: 'Highlight colour hex' })
  @IsOptional()
  @IsString()
  highlightColor?: string;

  @ApiPropertyOptional({ description: 'User UUIDs to @mention', type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  mentionUserIds?: string[];
}
