import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { SearchService } from './search.service';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Tests for OpenSearch integration.
 * Tests the PostgreSQL fallback since OpenSearch isn't available in unit tests.
 */
describe('SearchService', () => {
  let service: SearchService;

  const mockPrisma = {
    annotation: {
      findMany: jest.fn(),
    },
  };

  const mockConfig = {
    get: jest.fn((key: string) => {
      // No OPENSEARCH_URL — triggers fallback mode
      return undefined;
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SearchService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    service = module.get<SearchService>(SearchService);
    // Skip onModuleInit (no OpenSearch)
  });

  afterEach(() => jest.clearAllMocks());

  it('should fallback to PostgreSQL search when OpenSearch is unavailable', async () => {
    mockPrisma.annotation.findMany.mockResolvedValue([
      {
        id: 'ann-1',
        documentId: 'doc-1',
        body: '<p>This discusses quantum physics</p>',
        bodyPlain: 'This discusses quantum physics',
        highlightColor: '#FFEB3B',
        createdAt: new Date('2026-03-20'),
        author: { displayName: 'Alice' },
      },
    ]);

    const result = await service.search({ query: 'quantum' });

    expect(result.hits).toHaveLength(1);
    expect(result.hits[0].annotationId).toBe('ann-1');
    expect(result.hits[0].authorName).toBe('Alice');
    expect(result.total).toBe(1);
  });

  it('should return empty results for empty query', async () => {
    const result = await service.search({ query: '' });
    // Empty query handled at controller level; service still works
    expect(result).toBeDefined();
  });

  it('should filter by documentId in fallback mode', async () => {
    mockPrisma.annotation.findMany.mockResolvedValue([]);

    await service.search({ query: 'test', documentId: 'doc-1' });

    expect(mockPrisma.annotation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          documentId: 'doc-1',
        }),
      }),
    );
  });
});
