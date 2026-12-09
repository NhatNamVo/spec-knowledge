import type { DatabaseSync } from 'node:sqlite';
import type { ListFilter, NewSpec, SearchHit, Spec, SpecChanges, SpecLink, SpecRevision } from '../domain/types.ts';
import { DuplicateSlugError, SpecNotFoundError } from '../domain/errors.ts';

interface SpecRow {
  id: number;
  slug: string;
  title: string;
  kind: string;
  body: string;
  tags: string;
  version: number;
  created_at: string;
  updated_at: string;
}

const DEFAULT_LIST_LIMIT = 50;

export class SpecRepository {
  constructor(private readonly db: DatabaseSync) {}

  create(input: NewSpec): Spec {
    const now = new Date().toISOString();
    return this.transaction(() => {
      if (this.findRow(input.slug)) throw new DuplicateSlugError(input.slug);
      const { lastInsertRowid } = this.db
        .prepare(
          `INSERT INTO specs (slug, title, kind, body, tags, version, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
        )
        .run(input.slug, input.title, input.kind, input.body, JSON.stringify(input.tags), now, now);
      this.saveRevision(Number(lastInsertRowid), 1, input.title, input.body, now);
      return this.getBySlug(input.slug);
    });
  }

  getBySlug(slug: string): Spec {
    return toSpec(this.requireRow(slug));
  }

  update(slug: string, changes: SpecChanges): Spec {
    const now = new Date().toISOString();
    return this.transaction(() => {
      const current = toSpec(this.requireRow(slug));
      const next = { ...current, ...definedOnly(changes), version: current.version + 1 };
      this.db
        .prepare(`UPDATE specs SET title = ?, kind = ?, body = ?, tags = ?, version = ?, updated_at = ? WHERE id = ?`)
        .run(next.title, next.kind, next.body, JSON.stringify(next.tags), next.version, now, current.id);
      this.saveRevision(current.id, next.version, next.title, next.body, now);
      return this.getBySlug(slug);
    });
  }

  delete(slug: string): void {
    const row = this.requireRow(slug);
    this.db.prepare('DELETE FROM specs WHERE id = ?').run(row.id);
  }

  list(filter: ListFilter = {}): Spec[] {
    const clauses: string[] = [];
    const params: (string | number)[] = [];
    if (filter.kind) {
      clauses.push('kind = ?');
      params.push(filter.kind);
    }
    if (filter.tag) {
      clauses.push('EXISTS (SELECT 1 FROM json_each(specs.tags) WHERE value = ?)');
      params.push(filter.tag);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    params.push(filter.limit ?? DEFAULT_LIST_LIMIT);
    const rows = this.db.prepare(`SELECT * FROM specs ${where} ORDER BY id DESC LIMIT ?`).all(...params) as unknown as SpecRow[];
    return rows.map(toSpec);
  }

  search(query: string, limit: number): SearchHit[] {
    const match = toMatchExpression(query);
    if (!match) return [];
    const rows = this.db
      .prepare(
        `SELECT s.slug, s.title, s.kind, -bm25(specs_fts) AS score,
                snippet(specs_fts, -1, '', '', '…', 16) AS snippet
         FROM specs_fts JOIN specs s ON s.id = specs_fts.rowid
         WHERE specs_fts MATCH ?
         ORDER BY bm25(specs_fts)
         LIMIT ?`,
      )
      .all(match, limit) as unknown as SearchHit[];
    return rows.map((row) => ({ ...row }));
  }

  history(slug: string): SpecRevision[] {
    const row = this.requireRow(slug);
    const rows = this.db
      .prepare('SELECT version, title, body, saved_at AS savedAt FROM spec_revisions WHERE spec_id = ? ORDER BY version DESC')
      .all(row.id) as unknown as SpecRevision[];
    return rows.map((r) => ({ ...r }));
  }

  link(from: string, to: string, relation: string): void {
    const source = this.requireRow(from);
    const target = this.requireRow(to);
    this.db
      .prepare('INSERT OR IGNORE INTO spec_links (from_id, to_id, relation) VALUES (?, ?, ?)')
      .run(source.id, target.id, relation);
  }

  links(slug: string): SpecLink[] {
    const row = this.requireRow(slug);
    const rows = this.db
      .prepare(
        `SELECT a.slug AS "from", b.slug AS "to", l.relation
         FROM spec_links l JOIN specs a ON a.id = l.from_id JOIN specs b ON b.id = l.to_id
         WHERE l.from_id = ? OR l.to_id = ?
         ORDER BY a.slug, b.slug, l.relation`,
      )
      .all(row.id, row.id) as unknown as SpecLink[];
    return rows.map((r) => ({ ...r }));
  }

  idOf(slug: string): number {
    return this.requireRow(slug).id;
  }

  private saveRevision(specId: number, version: number, title: string, body: string, savedAt: string): void {
    this.db
      .prepare('INSERT INTO spec_revisions (spec_id, version, title, body, saved_at) VALUES (?, ?, ?, ?, ?)')
      .run(specId, version, title, body, savedAt);
  }

  private findRow(slug: string): SpecRow | undefined {
    return this.db.prepare('SELECT * FROM specs WHERE slug = ?').get(slug) as SpecRow | undefined;
  }

  private requireRow(slug: string): SpecRow {
    const row = this.findRow(slug);
    if (!row) throw new SpecNotFoundError(slug);
    return row;
  }

  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}

function toSpec(row: SpecRow): Spec {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    kind: row.kind,
    body: row.body,
    tags: JSON.parse(row.tags) as string[],
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function definedOnly(changes: SpecChanges): SpecChanges {
  return Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
}

function toMatchExpression(query: string): string {
  const tokens = query.match(/[\p{L}\p{N}_]+/gu) ?? [];
  return tokens.map((token) => `"${token}"`).join(' ');
}
