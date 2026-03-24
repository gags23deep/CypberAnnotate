/** Shared annotation types — mirrors the backend Prisma model & DTOs. */

export type AnnotationLayer = 'public' | 'private' | 'instructor' | 'group';
export type AnchorType = 'text' | 'area' | 'page' | 'timestamp';

/** Minimum 6 configurable colours (PRD 5.1). */
export const HIGHLIGHT_COLORS = [
  { name: 'Yellow', hex: '#FFEB3B' },
  { name: 'Green', hex: '#66BB6A' },
  { name: 'Blue', hex: '#42A5F5' },
  { name: 'Pink', hex: '#EC407A' },
  { name: 'Orange', hex: '#FFA726' },
  { name: 'Purple', hex: '#AB47BC' },
  { name: 'Teal', hex: '#26A69A' },
  { name: 'Red', hex: '#EF5350' },
] as const;

export interface TextAnchor {
  startOffset: number;
  endOffset: number;
  quote: string;
  context?: {
    prefix?: string;
    suffix?: string;
    pageNumber?: number;
  };
}

export interface AreaAnchor {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TimestampAnchor {
  startTime: number;
  endTime: number;
}

export interface PageAnchor {
  page: number;
}

export type AnchorData = TextAnchor | AreaAnchor | TimestampAnchor | PageAnchor;

export interface UserSummary {
  id: string;
  displayName: string;
  avatarUrl?: string | null;
}

export interface MentionRecord {
  id: string;
  mentionedUser: UserSummary;
}

export interface Annotation {
  id: string;
  documentId: string;
  assignmentId?: string | null;
  authorId: string;
  parentId?: string | null;
  layer: AnnotationLayer;
  groupId?: string | null;
  anchorType: AnchorType;
  anchorData: AnchorData;
  body: string;
  bodyPlain?: string | null;
  mediaUrl?: string | null;
  mediaType?: string | null;
  highlightColor: string;
  isResolved: boolean;
  wordCount?: number | null;
  aiQualityScore?: number | null;
  createdAt: string;
  updatedAt: string;

  author: UserSummary;
  mentions?: MentionRecord[];
  replies?: Annotation[];
}

export interface AnnotationListResponse {
  data: Annotation[];
  nextCursor: string | null;
}
