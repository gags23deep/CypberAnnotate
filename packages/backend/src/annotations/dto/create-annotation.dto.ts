import {
  IsString,
  IsOptional,
  IsEnum,
  IsUUID,
  IsObject,
  IsInt,
  Min,
  MaxLength,
  IsArray,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum AnnotationLayer {
  PUBLIC = 'public',
  PRIVATE = 'private',
  INSTRUCTOR = 'instructor',
  GROUP = 'group',
}

export enum AnchorType {
  TEXT = 'text',
  AREA = 'area',
  PAGE = 'page',
  TIMESTAMP = 'timestamp',
}

export class CreateAnnotationDto {
  @ApiProperty({ description: 'Document UUID' })
  @IsUUID()
  documentId!: string;

  @ApiPropertyOptional({ description: 'Assignment UUID' })
  @IsOptional()
  @IsUUID()
  assignmentId?: string;

  @ApiPropertyOptional({ description: 'Parent annotation UUID for threaded replies' })
  @IsOptional()
  @IsUUID()
  parentId?: string;

  @ApiProperty({ enum: AnnotationLayer, default: AnnotationLayer.PUBLIC })
  @IsEnum(AnnotationLayer)
  layer: AnnotationLayer = AnnotationLayer.PUBLIC;

  @ApiPropertyOptional({ description: 'Group UUID when layer is group' })
  @IsOptional()
  @IsUUID()
  groupId?: string;

  @ApiProperty({ enum: AnchorType })
  @IsEnum(AnchorType)
  anchorType!: AnchorType;

  @ApiProperty({
    description:
      'Anchor data — text: {startOffset,endOffset,quote,context}, area: {page,x,y,width,height}, timestamp: {startTime,endTime}, page: {page}',
  })
  @IsObject()
  anchorData!: Record<string, any>;

  @ApiProperty({ description: 'Rich text body (sanitised HTML)' })
  @IsString()
  @MaxLength(50000)
  body!: string;

  @ApiPropertyOptional({ description: 'Plain-text body for search/AI' })
  @IsOptional()
  @IsString()
  bodyPlain?: string;

  @ApiPropertyOptional({ description: 'S3 URL for audio/video annotation' })
  @IsOptional()
  @IsString()
  mediaUrl?: string;

  @ApiPropertyOptional({ enum: ['audio', 'video'] })
  @IsOptional()
  @IsString()
  mediaType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  mediaDurationSeconds?: number;

  @ApiPropertyOptional({ description: 'Highlight colour hex', default: '#FFEB3B' })
  @IsOptional()
  @IsString()
  highlightColor?: string;

  @ApiPropertyOptional({ description: 'User UUIDs to @mention', type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  mentionUserIds?: string[];
}
