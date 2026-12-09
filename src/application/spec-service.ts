import type { ListFilter, NewSpec, SearchHit, Spec, SpecChanges, SpecLink, SpecRevision } from '../domain/types.ts';
import type { SpecRepository } from '../store/spec-repository.ts';
import type { VectorHit, VectorStore } from '../store/vector-store.ts';
import type { Embedder } from '../embedding/embedder.ts';
import { EmbeddingError } from '../domain/errors.ts';

export interface SaveResult {
  spec: Spec;
  warning?: string;
}

export class SpecService {
  constructor(
    private readonly repo: SpecRepository,
    private readonly vectors: VectorStore,
    private readonly embedder: Embedder | null,
  ) {}

  async create(input: NewSpec): Promise<SaveResult> {
    return this.withEmbedding(this.repo.create(input));
  }

  async update(slug: string, changes: SpecChanges): Promise<SaveResult> {
    return this.withEmbedding(this.repo.update(slug, changes));
  }

  get(slug: string): Spec {
    return this.repo.getBySlug(slug);
  }

  delete(slug: string): void {
    this.repo.delete(slug);
  }

  list(filter: ListFilter): Spec[] {
    return this.repo.list(filter);
  }

  search(query: string, limit: number): SearchHit[] {
    return this.repo.search(query, limit);
  }

  history(slug: string): SpecRevision[] {
    return this.repo.history(slug);
  }

  link(from: string, to: string, relation: string): void {
    this.repo.link(from, to, relation);
  }

  links(slug: string): SpecLink[] {
    return this.repo.links(slug);
  }

  async semanticSearch(query: string, limit: number): Promise<VectorHit[]> {
    const embedder = this.requireEmbedder();
    const [vector] = await embedder.embed([query]);
    return this.vectors.nearest(vector, embedder.model, limit);
  }

  async reindex(): Promise<number> {
    const embedder = this.requireEmbedder();
    const pending = this.vectors.missing(embedder.model);
    const vectors = await embedder.embed(pending.map((spec) => embeddingText(spec)));
    pending.forEach((spec, i) => this.vectors.upsert(spec.id, embedder.model, vectors[i]));
    return pending.length;
  }

  private async withEmbedding(spec: Spec): Promise<SaveResult> {
    if (!this.embedder) return { spec };
    try {
      const [vector] = await this.embedder.embed([embeddingText(spec)]);
      this.vectors.upsert(spec.id, this.embedder.model, vector);
      return { spec };
    } catch (error) {
      if (!(error instanceof EmbeddingError)) throw error;
      return { spec, warning: `Saved without embedding: ${error.message}. Run spec_reindex later.` };
    }
  }

  private requireEmbedder(): Embedder {
    if (!this.embedder) {
      throw new EmbeddingError('Semantic search is not configured. Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN.');
    }
    return this.embedder;
  }
}

function embeddingText(spec: { title: string; body: string }): string {
  return `${spec.title}\n\n${spec.body}`;
}
