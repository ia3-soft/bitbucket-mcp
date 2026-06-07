// src/lib/env.ts
//
// Cloudflare Worker bindings. This type references Workers-runtime globals
// (KVNamespace, DurableObjectNamespace), so it is kept separate from the
// transport-agnostic data types in types.ts — the Node stdio entry point
// (local.ts) and the shared tool code never import it.

export interface Env {
  OAUTH_KV: KVNamespace;
  MCP_AGENT: DurableObjectNamespace;
  BITBUCKET_CLIENT_ID: string;
  BITBUCKET_CLIENT_SECRET: string;
}
