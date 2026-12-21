import { useTestDatabase } from '../db';

describe('migrations (integration)', () => {
  const db = useTestDatabase();

  it('create every model table on an empty database', async () => {
    const rows = await db.prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`;

    expect(rows.map((row) => row.tablename)).toEqual([
      'AssistantConversation',
      'AssistantMessage',
      'AssistantToolCall',
      'AuthIdentity',
      'Cart',
      'CartItem',
      'Category',
      'Order',
      'OrderItem',
      'PasswordResetToken',
      'PendingAssistantAction',
      'Product',
      'RateLimitBucket',
      'RefreshToken',
      'SearchLog',
      'User',
      '_prisma_migrations',
    ]);
  });

  it('enable the vector and pg_trgm extensions', async () => {
    const rows = await db.prisma.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname IN ('vector', 'pg_trgm') ORDER BY extname`;

    expect(rows.map((row) => row.extname)).toEqual(['pg_trgm', 'vector']);
  });

  it('index product embeddings with HNSW (cosine) and searchText with trigrams', async () => {
    const rows = await db.prisma.$queryRaw<{ indexname: string; indexdef: string }[]>`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE tablename = 'Product' AND indexname IN ('Product_embedding_hnsw_idx', 'Product_searchText_trgm_idx')
      ORDER BY indexname`;

    expect(rows).toHaveLength(2);
    expect(rows[0]?.indexdef).toContain('USING hnsw (embedding vector_cosine_ops)');
    expect(rows[1]?.indexdef).toContain('USING gin ("searchText" gin_trgm_ops)');
  });

  it('store a 768-dimension embedding column', async () => {
    const rows = await db.prisma.$queryRaw<{ type: string }[]>`
      SELECT format_type(atttypid, atttypmod) AS type FROM pg_attribute
      WHERE attrelid = '"Product"'::regclass AND attname = 'embedding'`;

    expect(rows[0]?.type).toBe('vector(768)');
  });
});
