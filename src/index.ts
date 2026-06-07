// src/index.ts
import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { BitbucketMCP } from "./mcp-server";
import { BitbucketAuthHandler } from "./auth/bitbucket-handler";
import type { Env } from "./lib/env";

export { BitbucketMCP };

export default new OAuthProvider({
  apiRoute: "/sse",
  apiHandler: BitbucketMCP.mount("/sse"),
  defaultHandler: {
    // OAuthProvider types defaultHandler's env as `unknown`; narrow it to our
    // Env at this single boundary so the handler stays strongly typed.
    fetch: (request: Request, env: unknown) =>
      BitbucketAuthHandler.fetch(request, env as Env),
  },
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/token",
  clientRegistrationEndpoint: "/register",
});
