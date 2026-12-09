export interface Spec {
  id: number;
  slug: string;
  title: string;
  kind: string;
  body: string;
  tags: string[];
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface NewSpec {
  slug: string;
  title: string;
  kind: string;
  body: string;
  tags: string[];
}

export type SpecChanges = Partial<Pick<Spec, 'title' | 'kind' | 'body' | 'tags'>>;

export interface SpecRevision {
  version: number;
  title: string;
  body: string;
  savedAt: string;
}

export interface SpecLink {
  from: string;
  to: string;
  relation: string;
}

export interface SearchHit {
  slug: string;
  title: string;
  kind: string;
  score: number;
  snippet: string;
}

export interface ListFilter {
  kind?: string;
  tag?: string;
  limit?: number;
}
