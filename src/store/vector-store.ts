import type { DatabaseSync } from 'node:sqlite';

export interface VectorHit {
  slug: string;
  title: string;
  kind: string;
  score: number;
}

export interface UnembeddedSpec {
  id: number;
  slug: string;
  title: string;
  body: string;
}

interface VectorRow {
  slug: string;
  title: string;
  kind: string;
  vector: Uint8Array;
}

export class VectorStore {
  constructor(private readonly db: DatabaseSync) {}

  upsert(specId: number, model: string, vector: Float32Array): void {
    this.db
      .prepare(
        `INSERT INTO spec_vectors (spec_id, model, vector) VALUES (?, ?, ?)
         ON CONFLICT(spec_id) DO UPDATE SET model = excluded.model, vector = excluded.vector`,
      )
      .run(specId, model, new Uint8Array(normalize(vector).buffer));
  }

  nearest(query: Float32Array, model: string, limit: number): VectorHit[] {
    const target = normalize(query);
    const rows = this.db
      .prepare(
        `SELECT s.slug, s.title, s.kind, v.vector
         FROM spec_vectors v JOIN specs s ON s.id = v.spec_id
         WHERE v.model = ?`,
      )
      .all(model) as unknown as VectorRow[];
    return rows
      .map((row) => ({ slug: row.slug, title: row.title, kind: row.kind, score: dot(target, toFloats(row.vector)) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  missing(model: string): UnembeddedSpec[] {
    const rows = this.db
      .prepare(
        `SELECT s.id, s.slug, s.title, s.body FROM specs s
         LEFT JOIN spec_vectors v ON v.spec_id = s.id AND v.model = ?
         WHERE v.spec_id IS NULL ORDER BY s.id`,
      )
      .all(model) as unknown as UnembeddedSpec[];
    return rows.map((r) => ({ ...r }));
  }
}

function normalize(vector: Float32Array): Float32Array {
  const norm = Math.hypot(...vector);
  return norm === 0 ? Float32Array.from(vector) : vector.map((v) => v / norm);
}

function toFloats(bytes: Uint8Array): Float32Array {
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

function dot(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return -Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}
