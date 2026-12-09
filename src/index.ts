#!/usr/bin/env node
import { homedir } from 'node:os';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { loadConfig } from './config.ts';
import { openDatabase } from './store/database.ts';
import { SpecRepository } from './store/spec-repository.ts';
import { VectorStore } from './store/vector-store.ts';
import { CloudflareEmbedder } from './embedding/cloudflare-embedder.ts';
import { SpecService } from './application/spec-service.ts';
import { createServer } from './server.ts';

async function main(): Promise<void> {
  const config = loadConfig(process.env, homedir());
  const db = openDatabase(config.databasePath);
  const embedder = config.cloudflare ? new CloudflareEmbedder(config.cloudflare) : null;
  const service = new SpecService(new SpecRepository(db), new VectorStore(db), embedder);
  const server = createServer(service);

  const shutdown = async () => {
    await server.close();
    db.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await server.connect(new StdioServerTransport());
  console.error(`spec-knowledge ready (db: ${config.databasePath}, semantic search: ${embedder ? embedder.model : 'disabled'})`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
