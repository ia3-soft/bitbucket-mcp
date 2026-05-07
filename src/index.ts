// src/index.ts
import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { BitbucketMCP } from "./mcp-server";
import { BitbucketAuthHandler } from "./auth/bitbucket-handler";

export { BitbucketMCP };

export default new OAuthProvider({
  apiRoute: "/sse",
  apiHandler: BitbucketMCP.mount("/sse"),
  defaultHandler: {
    fetch: BitbucketAuthHandler.fetch,
  },
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/token",
  clientRegistrationEndpoint: "/register",
});
