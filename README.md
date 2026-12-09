# spec-knowledge

MCP server that stores specs (features, decisions, notes) in a local SQLite database, with keyword full-text search and semantic search powered by Cloudflare Workers AI embeddings (`@cf/baai/bge-m3`, 1024 dimensions).

## Requirements

- Node.js 22.13+ (uses the built-in `node:sqlite`, no native modules)
- Optional: a Cloudflare account ID and an API token with the **Workers AI** permission, for semantic search

## Install

```sh
git clone https://github.com/NhatNamVo/spec-knowledge.git
cd spec-knowledge
npm install
npm run build
```

## Use with Claude Code

```sh
claude mcp add spec-knowledge \
  -e CLOUDFLARE_ACCOUNT_ID=<account-id> \
  -e CLOUDFLARE_API_TOKEN=<api-token> \
  -- node /absolute/path/to/spec-knowledge/dist/index.js
```

Without the Cloudflare variables everything works except `spec_semantic_search` and `spec_reindex`.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `SPEC_KNOWLEDGE_DB` | `~/.spec-knowledge/specs.db` | SQLite database file |
| `CLOUDFLARE_ACCOUNT_ID` | — | Enables semantic search |
| `CLOUDFLARE_API_TOKEN` | — | Enables semantic search |
| `SPEC_KNOWLEDGE_EMBED_MODEL` | `@cf/baai/bge-m3` | Workers AI embedding model (must return 1024-dim vectors) |

## Tools

| Tool | Description |
|---|---|
| `spec_create` | Create a spec (`slug`, `title`, `body`, optional `kind`, `tags`) |
| `spec_get` | Get a spec by slug |
| `spec_update` | Update fields; every change creates a new version |
| `spec_delete` | Delete a spec with its history, links and embedding |
| `spec_list` | List specs, filter by `kind` or `tag` |
| `spec_search` | Keyword search (SQLite FTS5, BM25 ranking) |
| `spec_semantic_search` | Meaning-based search via Cloudflare embeddings |
| `spec_history` | All versions of a spec |
| `spec_link` / `spec_links` | Relate specs (`depends_on`, `implements`, ...) and list relations |
| `spec_reindex` | Embed specs saved while Cloudflare was unavailable |

If the embedding call fails during create/update, the spec is still saved and the response includes a warning; run `spec_reindex` later.

## Development

```sh
npm test        # node:test suite
npm run lint    # type check
npm run dev     # run from source
```
