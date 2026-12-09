import type { Embedder } from './embedder.ts';
import { EmbeddingError } from '../domain/errors.ts';

export interface CloudflareEmbedderOptions {
  accountId: string;
  apiToken: string;
  model?: string;
  dimensions?: number;
  batchSize?: number;
  fetch?: typeof fetch;
}

interface WorkersAiResponse {
  success: boolean;
  result?: { data?: number[][] };
  errors?: { code?: number; message: string }[];
}

export const DEFAULT_MODEL = '@cf/baai/bge-m3';
export const DEFAULT_DIMENSIONS = 1024;
const DEFAULT_BATCH_SIZE = 32;

export class CloudflareEmbedder implements Embedder {
  readonly model: string;
  private readonly dimensions: number;
  private readonly batchSize: number;
  private readonly endpoint: string;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: CloudflareEmbedderOptions) {
    this.model = options.model ?? DEFAULT_MODEL;
    this.dimensions = options.dimensions ?? DEFAULT_DIMENSIONS;
    this.batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
    this.endpoint = `https://api.cloudflare.com/client/v4/accounts/${options.accountId}/ai/run/${this.model}`;
    this.fetchImpl = options.fetch ?? fetch;
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    const vectors: Float32Array[] = [];
    for (let start = 0; start < texts.length; start += this.batchSize) {
      vectors.push(...(await this.embedBatch(texts.slice(start, start + this.batchSize))));
    }
    return vectors;
  }

  private async embedBatch(texts: string[]): Promise<Float32Array[]> {
    const response = await this.fetchImpl(this.endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.options.apiToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: texts }),
    });
    const payload = (await response.json().catch(() => ({ success: false }))) as WorkersAiResponse;
    if (!response.ok || !payload.success) {
      const reason = payload.errors?.map((e) => e.message).join('; ') || `HTTP ${response.status}`;
      throw new EmbeddingError(`Cloudflare Workers AI request failed: ${reason}`);
    }
    const data = payload.result?.data ?? [];
    if (data.length !== texts.length) {
      throw new EmbeddingError(`Expected ${texts.length} embeddings, received ${data.length}`);
    }
    return data.map((values) => {
      if (values.length !== this.dimensions) {
        throw new EmbeddingError(`Expected ${this.dimensions}-dimension vectors from ${this.model}, received ${values.length}`);
      }
      return Float32Array.from(values);
    });
  }
}
