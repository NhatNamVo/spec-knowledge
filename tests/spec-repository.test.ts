import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/store/database.ts';
import { SpecRepository } from '../src/store/spec-repository.ts';
import { SpecNotFoundError, DuplicateSlugError } from '../src/domain/errors.ts';

let repo: SpecRepository;

beforeEach(() => {
  repo = new SpecRepository(openDatabase(':memory:'));
});

describe('create', () => {
  test('assigns id, version 1 and timestamps', () => {
    const spec = repo.create({ slug: 'auth-login', title: 'Login', kind: 'feature', body: 'Users log in', tags: ['auth'] });
    assert.ok(spec.id > 0);
    assert.equal(spec.version, 1);
    assert.deepEqual(spec.tags, ['auth']);
    assert.ok(spec.createdAt);
    assert.equal(spec.createdAt, spec.updatedAt);
  });

  test('rejects duplicate slug', () => {
    repo.create({ slug: 'a', title: 'A', kind: 'note', body: '', tags: [] });
    assert.throws(() => repo.create({ slug: 'a', title: 'B', kind: 'note', body: '', tags: [] }), DuplicateSlugError);
  });
});

describe('get', () => {
  test('finds by slug', () => {
    const created = repo.create({ slug: 'x', title: 'X', kind: 'note', body: 'b', tags: [] });
    assert.deepEqual(repo.getBySlug('x'), created);
  });

  test('throws when slug missing', () => {
    assert.throws(() => repo.getBySlug('nope'), SpecNotFoundError);
  });
});

describe('update', () => {
  test('bumps version and keeps previous version in history', () => {
    repo.create({ slug: 's', title: 'v1', kind: 'note', body: 'one', tags: [] });
    const updated = repo.update('s', { body: 'two' });
    assert.equal(updated.version, 2);
    assert.equal(updated.body, 'two');
    assert.equal(updated.title, 'v1');
    const history = repo.history('s');
    assert.deepEqual(history.map((h) => [h.version, h.body]), [[2, 'two'], [1, 'one']]);
  });

  test('throws when slug missing', () => {
    assert.throws(() => repo.update('nope', { body: 'x' }), SpecNotFoundError);
  });
});

describe('delete', () => {
  test('removes spec, history and links', () => {
    repo.create({ slug: 'a', title: 'A', kind: 'note', body: '', tags: [] });
    repo.create({ slug: 'b', title: 'B', kind: 'note', body: '', tags: [] });
    repo.link('a', 'b', 'depends_on');
    repo.delete('a');
    assert.throws(() => repo.getBySlug('a'), SpecNotFoundError);
    assert.deepEqual(repo.links('b'), []);
  });
});

describe('list', () => {
  test('filters by kind and tag, newest first', () => {
    repo.create({ slug: 'a', title: 'A', kind: 'feature', body: '', tags: ['x'] });
    repo.create({ slug: 'b', title: 'B', kind: 'feature', body: '', tags: ['y'] });
    repo.create({ slug: 'c', title: 'C', kind: 'decision', body: '', tags: ['x'] });
    assert.deepEqual(repo.list({ kind: 'feature' }).map((s) => s.slug), ['b', 'a']);
    assert.deepEqual(repo.list({ tag: 'x' }).map((s) => s.slug), ['c', 'a']);
  });
});

describe('search', () => {
  test('ranks full-text matches across title and body', () => {
    repo.create({ slug: 'pay', title: 'Payment flow', kind: 'feature', body: 'Stripe checkout', tags: [] });
    repo.create({ slug: 'login', title: 'Login', kind: 'feature', body: 'password reset', tags: [] });
    const hits = repo.search('checkout', 10);
    assert.deepEqual(hits.map((h) => h.slug), ['pay']);
    assert.ok(hits[0].snippet.includes('checkout'));
  });

  test('reflects updates', () => {
    repo.create({ slug: 's', title: 'T', kind: 'note', body: 'alpha', tags: [] });
    repo.update('s', { body: 'beta' });
    assert.equal(repo.search('alpha', 10).length, 0);
    assert.equal(repo.search('beta', 10).length, 1);
  });

  test('treats punctuation in queries as plain text', () => {
    repo.create({ slug: 's', title: 'T', kind: 'note', body: 'node-sqlite "quoted"', tags: [] });
    assert.equal(repo.search('node-sqlite "quoted', 10).length, 1);
  });
});

describe('links', () => {
  test('returns outgoing and incoming links', () => {
    repo.create({ slug: 'a', title: 'A', kind: 'note', body: '', tags: [] });
    repo.create({ slug: 'b', title: 'B', kind: 'note', body: '', tags: [] });
    repo.link('a', 'b', 'implements');
    assert.deepEqual(repo.links('a'), [{ from: 'a', to: 'b', relation: 'implements' }]);
    assert.deepEqual(repo.links('b'), [{ from: 'a', to: 'b', relation: 'implements' }]);
  });

  test('ignores duplicate link', () => {
    repo.create({ slug: 'a', title: 'A', kind: 'note', body: '', tags: [] });
    repo.create({ slug: 'b', title: 'B', kind: 'note', body: '', tags: [] });
    repo.link('a', 'b', 'implements');
    repo.link('a', 'b', 'implements');
    assert.equal(repo.links('a').length, 1);
  });

  test('throws when target missing', () => {
    repo.create({ slug: 'a', title: 'A', kind: 'note', body: '', tags: [] });
    assert.throws(() => repo.link('a', 'ghost', 'x'), SpecNotFoundError);
  });
});
