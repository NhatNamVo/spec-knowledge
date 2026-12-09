import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/store/database.ts';
import { SpecRepository } from '../src/store/spec-repository.ts';
import { VectorStore } from '../src/store/vector-store.ts';

let repo: SpecRepository;
let vectors: VectorStore;

beforeEach(() => {
  const db = openDatabase(':memory:');
  repo = new SpecRepository(db);
  vectors = new VectorStore(db);
});

function spec(slug: string): number {
  return repo.create({ slug, title: slug, kind: 'note', body: '', tags: [] }).id;
}

describe('VectorStore', () => {
  test('returns nearest specs by cosine similarity', () => {
    vectors.upsert(spec('east'), 'm', Float32Array.from([1, 0]));
    vectors.upsert(spec('north'), 'm', Float32Array.from([0, 1]));
    vectors.upsert(spec('northeast'), 'm', Float32Array.from([1, 1]));
    const hits = vectors.nearest(Float32Array.from([0.9, 1]), 'm', 2);
    assert.deepEqual(hits.map((h) => h.slug), ['northeast', 'north']);
    assert.ok(hits[0].score > hits[1].score);
  });

  test('ignores vectors from another model', () => {
    vectors.upsert(spec('a'), 'old', Float32Array.from([1, 0]));
    assert.deepEqual(vectors.nearest(Float32Array.from([1, 0]), 'new', 5), []);
  });

  test('upsert replaces existing vector', () => {
    const id = spec('a');
    vectors.upsert(id, 'm', Float32Array.from([1, 0]));
    vectors.upsert(id, 'm', Float32Array.from([0, 1]));
    const [hit] = vectors.nearest(Float32Array.from([0, 1]), 'm', 1);
    assert.ok(Math.abs(hit.score - 1) < 1e-6);
  });

  test('lists specs missing a vector for the model', () => {
    const a = spec('a');
    spec('b');
    vectors.upsert(a, 'm', Float32Array.from([1, 0]));
    assert.deepEqual(vectors.missing('m').map((s) => s.slug), ['b']);
  });

  test('vector removed with its spec', () => {
    vectors.upsert(spec('a'), 'm', Float32Array.from([1, 0]));
    repo.delete('a');
    assert.deepEqual(vectors.nearest(Float32Array.from([1, 0]), 'm', 5), []);
  });
});
