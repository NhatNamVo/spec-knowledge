import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import type { SpecService } from './application/spec-service.ts';
import { DuplicateSlugError, EmbeddingError, SpecNotFoundError } from './domain/errors.ts';

const SERVER_VERSION = '0.1.0';
const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:[-_/][a-z0-9]+)*$/, 'lowercase letters, digits and - _ / separators')
  .max(200);
const limit = z.number().int().min(1).max(100).default(10);

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };

export function createServer(service: SpecService): McpServer {
  const server = new McpServer({ name: 'spec-knowledge', version: SERVER_VERSION });

  server.registerTool(
    'spec_create',
    {
      description: 'Create a spec document (feature, decision, note, ...). Embeds it for semantic search when Cloudflare is configured.',
      inputSchema: z.object({
        slug,
        title: z.string().min(1),
        kind: z.string().min(1).default('note'),
        body: z.string(),
        tags: z.array(z.string()).default([]),
      }),
    },
    async (input) => run(() => service.create(input)),
  );

  server.registerTool(
    'spec_get',
    { description: 'Get a spec by slug.', inputSchema: z.object({ slug }) },
    async ({ slug }) => run(() => service.get(slug)),
  );

  server.registerTool(
    'spec_update',
    {
      description: 'Update fields of a spec. Creates a new version; previous versions stay in history.',
      inputSchema: z.object({
        slug,
        title: z.string().min(1).optional(),
        kind: z.string().min(1).optional(),
        body: z.string().optional(),
        tags: z.array(z.string()).optional(),
      }),
    },
    async ({ slug, ...changes }) => run(() => service.update(slug, changes)),
  );

  server.registerTool(
    'spec_delete',
    { description: 'Delete a spec with its history, links and embedding.', inputSchema: z.object({ slug }) },
    async ({ slug }) =>
      run(() => {
        service.delete(slug);
        return { deleted: slug };
      }),
  );

  server.registerTool(
    'spec_list',
    {
      description: 'List specs, newest first, optionally filtered by kind or tag.',
      inputSchema: z.object({ kind: z.string().optional(), tag: z.string().optional(), limit: limit.default(50) }),
    },
    async (filter) => run(() => service.list(filter).map(({ body: _body, ...summary }) => summary)),
  );

  server.registerTool(
    'spec_search',
    { description: 'Keyword full-text search over title, body and tags.', inputSchema: z.object({ query: z.string().min(1), limit }) },
    async ({ query, limit }) => run(() => service.search(query, limit)),
  );

  server.registerTool(
    'spec_semantic_search',
    {
      description: 'Meaning-based search using Cloudflare Workers AI embeddings (1024 dimensions).',
      inputSchema: z.object({ query: z.string().min(1), limit }),
    },
    async ({ query, limit }) => run(() => service.semanticSearch(query, limit)),
  );

  server.registerTool(
    'spec_history',
    { description: 'List all versions of a spec, newest first.', inputSchema: z.object({ slug }) },
    async ({ slug }) => run(() => service.history(slug)),
  );

  server.registerTool(
    'spec_link',
    {
      description: 'Link two specs with a relation such as depends_on, implements, supersedes.',
      inputSchema: z.object({ from: slug, to: slug, relation: z.string().min(1) }),
    },
    async ({ from, to, relation }) =>
      run(() => {
        service.link(from, to, relation);
        return { from, to, relation };
      }),
  );

  server.registerTool(
    'spec_links',
    { description: 'List incoming and outgoing links of a spec.', inputSchema: z.object({ slug }) },
    async ({ slug }) => run(() => service.links(slug)),
  );

  server.registerTool(
    'spec_reindex',
    { description: 'Embed every spec that has no embedding for the current model.', inputSchema: z.object({}) },
    async () => run(async () => ({ embedded: await service.reindex() })),
  );

  return server;
}

async function run(work: () => unknown): Promise<ToolResult> {
  try {
    const value = await work();
    return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
  } catch (error) {
    if (error instanceof SpecNotFoundError || error instanceof DuplicateSlugError || error instanceof EmbeddingError) {
      return { content: [{ type: 'text', text: error.message }], isError: true };
    }
    throw error;
  }
}
