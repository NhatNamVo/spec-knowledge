import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { openDatabase } from '../src/store/database.ts';
import { SpecRepository } from '../src/store/spec-repository.ts';
import { VectorStore } from '../src/store/vector-store.ts';
import { SpecService } from '../src/application/spec-service.ts';
import { createServer } from '../src/server.ts';
import { KeywordEmbedder } from './support/keyword-embedder.ts';

let client: Client;
let close: () => Promise<void>;

beforeEach(async () => {
  const db = openDatabase(':memory:');
  const service = new SpecService(new SpecRepository(db), new VectorStore(db), new KeywordEmbedder(['payment', 'login']));
  const server = createServer(service);
  client = new Client({ name: 'test', version: '0.0.0' });
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  await server.connect(serverEnd);
  await client.connect(clientEnd);
  close = async () => {
    await client.close();
    await server.close();
  };
});

afterEach(async () => close());

async function call(name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  const [first] = result.content as { type: string; text: string }[];
  return { isError: result.isError === true, text: first.text, json: () => JSON.parse(first.text) };
}

describe('MCP server', () => {
  test('exposes spec tools', async () => {
    const { tools } = await client.listTools();
    assert.deepEqual(
      tools.map((t) => t.name).sort(),
      [
        'spec_create',
        'spec_delete',
        'spec_get',
        'spec_history',
        'spec_link',
        'spec_links',
        'spec_list',
        'spec_reindex',
        'spec_search',
        'spec_semantic_search',
        'spec_update',
      ],
    );
  });

  test('create then get round-trips a spec', async () => {
    await call('spec_create', { slug: 'pay', title: 'Payment', kind: 'feature', body: 'payment flow', tags: ['billing'] });
    const got = (await call('spec_get', { slug: 'pay' })).json();
    assert.equal(got.title, 'Payment');
    assert.deepEqual(got.tags, ['billing']);
  });

  test('defaults kind and tags on create', async () => {
    const created = (await call('spec_create', { slug: 'n', title: 'N', body: 'b' })).json();
    assert.equal(created.spec.kind, 'note');
    assert.deepEqual(created.spec.tags, []);
  });

  test('rejects invalid slug', async () => {
    const result = await call('spec_create', { slug: 'Bad Slug!', title: 'x', body: '' });
    assert.equal(result.isError, true);
  });

  test('reports missing spec as tool error', async () => {
    const result = await call('spec_get', { slug: 'ghost' });
    assert.equal(result.isError, true);
    assert.match(result.text, /ghost/);
  });

  test('update, history and search work together', async () => {
    await call('spec_create', { slug: 's', title: 'S', body: 'first draft' });
    await call('spec_update', { slug: 's', body: 'login redesign' });
    assert.equal((await call('spec_history', { slug: 's' })).json().length, 2);
    assert.equal((await call('spec_search', { query: 'redesign' })).json()[0].slug, 's');
    assert.equal((await call('spec_semantic_search', { query: 'login' })).json()[0].slug, 's');
  });

  test('link and list links', async () => {
    await call('spec_create', { slug: 'a', title: 'A', body: '' });
    await call('spec_create', { slug: 'b', title: 'B', body: '' });
    await call('spec_link', { from: 'a', to: 'b', relation: 'depends_on' });
    assert.deepEqual((await call('spec_links', { slug: 'b' })).json(), [{ from: 'a', to: 'b', relation: 'depends_on' }]);
  });

  test('delete removes spec', async () => {
    await call('spec_create', { slug: 'a', title: 'A', body: '' });
    await call('spec_delete', { slug: 'a' });
    assert.deepEqual((await call('spec_list', {})).json(), []);
  });

  test('reindex reports count', async () => {
    assert.deepEqual((await call('spec_reindex', {})).json(), { embedded: 0 });
  });
});
