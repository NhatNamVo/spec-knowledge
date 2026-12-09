export interface Embedder {
  readonly model: string;
  embed(texts: string[]): Promise<Float32Array[]>;
}
