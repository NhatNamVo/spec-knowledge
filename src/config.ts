import { join } from 'node:path';

export interface Config {
  databasePath: string;
  cloudflare: { accountId: string; apiToken: string; model?: string } | null;
}

export function loadConfig(env: Record<string, string | undefined>, homeDir: string): Config {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = env.CLOUDFLARE_API_TOKEN;
  return {
    databasePath: env.SPEC_KNOWLEDGE_DB || join(homeDir, '.spec-knowledge', 'specs.db'),
    cloudflare: accountId && apiToken ? { accountId, apiToken, model: env.SPEC_KNOWLEDGE_EMBED_MODEL || undefined } : null,
  };
}
