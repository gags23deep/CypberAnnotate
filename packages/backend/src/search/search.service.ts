import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from '@opensearch-project/opensearch';
import { PrismaService } from '../prisma/prisma.service';

/**
 * OpenSearch integration for full-text annotation search.
 *
 * PRD 2.2: "Search: OpenSearch (full-text annotation search)"
 * PRD 15.2: "Search results: < 500ms"
 */

const INDEX_NAME = 'cyberannotate-annotations';

@Injectable()
export class SearchService implements OnModuleInit {
  private readonly logger = new Logger(SearchService.name);
  private client: Client | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleInit() {
    const url = this.config.get<string>('OPENSEARCH_URL');
    if (!url) {
      this.logger.warn('OPENSEARCH_URL not set — search disabled');
      return;
    }

    try {
      this.client = new Client({ node: url });
      await this.ensureIndex();
      this.logger.log(`OpenSearch connected: ${url}`);
    } catch (err) {
      this.logger.warn('OpenSearch connection failed — search disabled');
    }
  }

  /** Create the annotations index if it doesn't exist. */
  private async ensureIndex() {
    if (!this.client) return;

    const exists = await this.client.indices.exists({ index: INDEX_NAME });
    if (exists.body) return;

    await this.client.indices.create({
      index: INDEX_NAME,
      body: {
        settings: {
          number_of_shards: 1,
          number_of_replicas: 1,
          analysis: {
            analyzer: {
              annotation_analyzer: {
                type: 'standard',
                stopwords: '_english_',
              },
            },
          },
        },
        mappings: {
          properties: {
            annotationId: { type: 'keyword' },
            documentId: { type: 'keyword' },
            courseId: { type: 'keyword' },
            assignmentId: { type: 'keyword' },
            authorId: { type: 'keyword' },
            authorName: { type: 'text' },
            layer: { type: 'keyword' },
            body: { type: 'text', analyzer: 'annotation_analyzer' },
            bodyPlain: { type: 'text', analyzer: 'annotation_analyzer' },
            highlightColor: { type: 'keyword' },
            createdAt: { type: 'date' },
          },
        },
      },
    });

    this.logger.log(`Created OpenSearch index: ${INDEX_NAME}`);
  }

  // ── Index operations ────────────────────────────────────────────────────

  /** Index a single annotation (called after create/update). */
  async indexAnnotation(annotation: {
    id: string;
    documentId: string;
    assignmentId?: string | null;
    authorId: string;
    authorName: string;
    courseId: string;
    layer: string;
    body: string;
    bodyPlain?: string | null;
    highlightColor: string;
    createdAt: Date;
  }) {
    if (!this.client) return;

    try {
      await this.client.index({
        index: INDEX_NAME,
        id: annotation.id,
        body: {
          annotationId: annotation.id,
          documentId: annotation.documentId,
          courseId: annotation.courseId,
          assignmentId: annotation.assignmentId || null,
          authorId: annotation.authorId,
          authorName: annotation.authorName,
          layer: annotation.layer,
          body: annotation.body,
          bodyPlain: annotation.bodyPlain,
          highlightColor: annotation.highlightColor,
          createdAt: annotation.createdAt.toISOString(),
        },
        refresh: true,
      });
    } catch (err) {
      this.logger.error(`Failed to index annotation ${annotation.id}`, err);
    }
  }

  /** Remove annotation from index (soft delete). */
  async removeAnnotation(annotationId: string) {
    if (!this.client) return;

    try {
      await this.client.delete({
        index: INDEX_NAME,
        id: annotationId,
        refresh: true,
      });
    } catch (err) {
      // Ignore 404 — already removed
    }
  }

  // ── Search ──────────────────────────────────────────────────────────────

  /**
   * Full-text search across annotations.
   * PRD 15.2: Results in < 500ms.
   */
  async search(params: {
    query: string;
    courseId?: string;
    documentId?: string;
    assignmentId?: string;
    authorId?: string;
    layer?: string;
    limit?: number;
    offset?: number;
  }): Promise<{
    hits: Array<{
      annotationId: string;
      documentId: string;
      authorName: string;
      body: string;
      highlightColor: string;
      score: number;
      createdAt: string;
    }>;
    total: number;
  }> {
    if (!this.client) {
      return this.fallbackSearch(params);
    }

    const must: any[] = [
      {
        multi_match: {
          query: params.query,
          fields: ['body^2', 'bodyPlain', 'authorName'],
          type: 'best_fields',
          fuzziness: 'AUTO',
        },
      },
    ];

    const filter: any[] = [];
    if (params.courseId) filter.push({ term: { courseId: params.courseId } });
    if (params.documentId) filter.push({ term: { documentId: params.documentId } });
    if (params.assignmentId) filter.push({ term: { assignmentId: params.assignmentId } });
    if (params.authorId) filter.push({ term: { authorId: params.authorId } });
    if (params.layer) filter.push({ term: { layer: params.layer } });

    const response = await this.client.search({
      index: INDEX_NAME,
      body: {
        query: {
          bool: { must, filter },
        },
        sort: [{ _score: 'desc' }, { createdAt: 'desc' }],
        size: params.limit || 20,
        from: params.offset || 0,
        highlight: {
          fields: { body: {}, bodyPlain: {} },
          pre_tags: ['<mark>'],
          post_tags: ['</mark>'],
        },
      },
    });

    const hits = response.body.hits.hits.map((hit: any) => ({
      annotationId: hit._source.annotationId,
      documentId: hit._source.documentId,
      authorName: hit._source.authorName,
      body: hit.highlight?.body?.[0] || hit._source.body,
      highlightColor: hit._source.highlightColor,
      score: hit._score,
      createdAt: hit._source.createdAt,
    }));

    return {
      hits,
      total: (response.body.hits.total as any)?.value || 0,
    };
  }

  /** Fallback: search using PostgreSQL ILIKE when OpenSearch is unavailable. */
  private async fallbackSearch(params: {
    query: string;
    courseId?: string;
    documentId?: string;
    limit?: number;
  }) {
    const where: any = {
      deletedAt: null,
      OR: [
        { body: { contains: params.query, mode: 'insensitive' } },
        { bodyPlain: { contains: params.query, mode: 'insensitive' } },
      ],
    };
    if (params.documentId) where.documentId = params.documentId;

    const results = await this.prisma.annotation.findMany({
      where,
      take: params.limit || 20,
      orderBy: { createdAt: 'desc' },
      include: {
        author: { select: { displayName: true } },
      },
    });

    return {
      hits: results.map((r) => ({
        annotationId: r.id,
        documentId: r.documentId,
        authorName: r.author.displayName,
        body: r.body,
        highlightColor: r.highlightColor,
        score: 1,
        createdAt: r.createdAt.toISOString(),
      })),
      total: results.length,
    };
  }
}
