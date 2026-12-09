export class SpecNotFoundError extends Error {
  constructor(readonly slug: string) {
    super(`Spec "${slug}" not found`);
    this.name = 'SpecNotFoundError';
  }
}

export class DuplicateSlugError extends Error {
  constructor(readonly slug: string) {
    super(`Spec "${slug}" already exists`);
    this.name = 'DuplicateSlugError';
  }
}

export class EmbeddingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmbeddingError';
  }
}
