import type { Embedder } from '../../src/embedding/embedder.ts';

export class KeywordEmbedder implements Embedder {
  readonly model = 'keyword-test';

  constructor(private readonly vocabulary: string[]) {}

  async embed(texts: string[]): Promise<Float32Array[]> {
    return texts.map((text) => {
      const lower = text.toLowerCase();
      return Float32Array.from(this.vocabulary.map((word) => (lower.includes(word) ? 1 : 0)));
    });
  }
}
