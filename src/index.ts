// src/index.ts
import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { BitbucketMCP } from "./mcp-server";
import { BitbucketAuthHandler } from "./auth/bitbucket-handler";
import type { Env } from "./lib/types";

export { BitbucketMCP };

export default new OAuthProvider({
  apiRoute: "/sse",
  apiHandler: BitbucketMCP.mount("/sse"),
  // BitbucketAuthHandler has a static fetch(request, env) that satisfies ExportedHandler at runtime
  defaultHandler: BitbucketAuthHandler as unknown as ExportedHandler,
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/token",
  clientRegistrationEndpoint: "/register",
});
