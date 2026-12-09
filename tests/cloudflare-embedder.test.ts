import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CloudflareEmbedder } from '../src/embedding/cloudflare-embedder.ts';
import { EmbeddingError } from '../src/domain/errors.ts';

interface Captured {
  url: string;
  init: RequestInit;
}

function fakeFetch(respond: (body: { text: string[] }) => Response, calls: Captured[] = []): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return respond(JSON.parse(String(init?.body)));
  }) as typeof fetch;
}

function vectorsResponse(count: number, dims: number): Response {
  const data = Array.from({ length: count }, (_, i) => Array.from({ length: dims }, () => i + 1));
  return Response.json({ success: true, result: { shape: [count, dims], data }, errors: [] });
}

describe('CloudflareEmbedder', () => {
  test('posts texts to the account model endpoint with bearer token', async () => {
    const calls: Captured[] = [];
    const embedder = new CloudflareEmbedder({
      accountId: 'acc',
      apiToken: 'tok',
      fetch: fakeFetch((body) => vectorsResponse(body.text.length, 1024), calls),
    });
    const vectors = await embedder.embed(['a', 'b']);
    assert.equal(calls[0].url, 'https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/baai/bge-m3');
    assert.equal((calls[0].init.headers as Record<string, string>).Authorization, 'Bearer tok');
    assert.equal(vectors.length, 2);
    assert.equal(vectors[1].length, 1024);
    assert.equal(vectors[1][0], 2);
  });

  test('splits large inputs into batches and preserves order', async () => {
    const calls: Captured[] = [];
    let offset = 0;
    const embedder = new CloudflareEmbedder({
      accountId: 'acc',
      apiToken: 'tok',
      batchSize: 2,
      fetch: fakeFetch((body) => {
        const data = body.text.map(() => Array.from({ length: 1024 }, () => ++offset));
        return Response.json({ success: true, result: { shape: [data.length, 1024], data }, errors: [] });
      }, calls),
    });
    const vectors = await embedder.embed(['a', 'b', 'c']);
    assert.equal(calls.length, 2);
    assert.equal(vectors.length, 3);
    assert.ok(vectors[2][0] > vectors[0][0]);
  });

  test('rejects vectors with unexpected dimensions', async () => {
    const embedder = new CloudflareEmbedder({
      accountId: 'acc',
      apiToken: 'tok',
      fetch: fakeFetch((body) => vectorsResponse(body.text.length, 768)),
    });
    await assert.rejects(embedder.embed(['a']), EmbeddingError);
  });

  test('surfaces API errors', async () => {
    const embedder = new CloudflareEmbedder({
      accountId: 'acc',
      apiToken: 'tok',
      fetch: fakeFetch(() => Response.json({ success: false, errors: [{ code: 10000, message: 'Authentication error' }] }, { status: 401 })),
    });
    await assert.rejects(embedder.embed(['a']), /Authentication error/);
  });

  test('returns empty list without calling the API', async () => {
    const calls: Captured[] = [];
    const embedder = new CloudflareEmbedder({ accountId: 'acc', apiToken: 'tok', fetch: fakeFetch(() => vectorsResponse(0, 1024), calls) });
    assert.deepEqual(await embedder.embed([]), []);
    assert.equal(calls.length, 0);
  });
});
