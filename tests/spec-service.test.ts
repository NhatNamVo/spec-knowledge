import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/store/database.ts';
import { SpecRepository } from '../src/store/spec-repository.ts';
import { VectorStore } from '../src/store/vector-store.ts';
import { SpecService } from '../src/application/spec-service.ts';
import { EmbeddingError } from '../src/domain/errors.ts';
import type { Embedder } from '../src/embedding/embedder.ts';
import { KeywordEmbedder } from './support/keyword-embedder.ts';

function build(embedder: Embedder | null) {
  const db = openDatabase(':memory:');
  return new SpecService(new SpecRepository(db), new VectorStore(db), embedder);
}

const failingEmbedder: Embedder = {
  model: 'broken',
  embed: async () => {
    throw new EmbeddingError('Cloudflare Workers AI request failed: HTTP 503');
  },
};

describe('SpecService with embedder', () => {
  let service: SpecService;
  beforeEach(() => {
    service = build(new KeywordEmbedder(['payment', 'login', 'search']));
  });

  test('semantic search finds spec embedded on create', async () => {
    await service.create({ slug: 'pay', title: 'Payment', kind: 'feature', body: 'payment checkout', tags: [] });
    await service.create({ slug: 'auth', title: 'Login', kind: 'feature', body: 'login form', tags: [] });
    const hits = await service.semanticSearch('how does payment work', 1);
    assert.deepEqual(hits.map((h) => h.slug), ['pay']);
  });

  test('re-embeds on update', async () => {
    await service.create({ slug: 's', title: 'S', kind: 'note', body: 'payment', tags: [] });
    await service.update('s', { body: 'login' });
    const [hit] = await service.semanticSearch('login', 1);
    assert.ok(hit.score > 0.99);
  });
});

describe('SpecService when embedding fails', () => {
  test('keeps the spec and returns a warning', async () => {
    const service = build(failingEmbedder);
    const result = await service.create({ slug: 's', title: 'S', kind: 'note', body: '', tags: [] });
    assert.equal(result.spec.slug, 's');
    assert.match(result.warning ?? '', /HTTP 503/);
  });
});

describe('SpecService without embedder', () => {
  test('semantic search reports it is not configured', async () => {
    const service = build(null);
    await assert.rejects(service.semanticSearch('x', 5), /CLOUDFLARE_ACCOUNT_ID/);
  });

  test('create returns no warning', async () => {
    const service = build(null);
    const result = await service.create({ slug: 's', title: 'S', kind: 'note', body: '', tags: [] });
    assert.equal(result.warning, undefined);
  });
});

describe('reindex', () => {
  test('embeds specs created while embedding was unavailable', async () => {
    const db = openDatabase(':memory:');
    const repo = new SpecRepository(db);
    const vectors = new VectorStore(db);
    await new SpecService(repo, vectors, null).create({ slug: 'pay', title: 'P', kind: 'note', body: 'payment', tags: [] });
    const service = new SpecService(repo, vectors, new KeywordEmbedder(['payment', 'login']));
    assert.equal(await service.reindex(), 1);
    assert.equal(await service.reindex(), 0);
    assert.deepEqual((await service.semanticSearch('payment', 1)).map((h) => h.slug), ['pay']);
  });
});
