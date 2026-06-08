# Contributing

Thanks for your interest in improving Bitbucket MCP.

## Development setup

- Node.js 20+
- `npm install`

## Checks

Run these before opening a pull request (CI runs them automatically too):

```sh
npm test          # unit tests
npm run typecheck # type-checks the Worker and Node builds
npm run build     # verifies the .mcpb bundle builds
```

## Workflow

`main` is protected — all changes land via pull request.

1. Fork the repo (or create a branch if you have write access).
2. Make your change, with tests where it makes sense.
3. Open a PR against `main`. Keep commits focused and use concise,
   Conventional-Commits-style messages (`type: summary`).

## Project layout

- `src/tools/` — Bitbucket API tool implementations (shared by both entry points)
- `src/register-tools.ts` — registers all tools on an MCP server
- `src/local.ts` — local stdio entry (Claude Desktop / MCP Inspector), token auth
- `src/mcp-server.ts` + `src/index.ts` — Cloudflare Worker entry, OAuth
- `manifest.json` — the `.mcpb` Claude Desktop extension manifest
