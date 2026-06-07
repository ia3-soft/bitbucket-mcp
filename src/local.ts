#!/usr/bin/env node
/**
 * Local stdio MCP server for testing with Claude Desktop.
 * Uses a token instead of OAuth. Two options (checked in order):
 *
 * 1. BITBUCKET_ACCESS_TOKEN — a Repository or Workspace Access Token (Bearer auth, no username).
 *    Create one under Repository settings > Access tokens (read scopes are enough).
 * 2. BITBUCKET_EMAIL + BITBUCKET_API_TOKEN — an Atlassian API token (Basic auth).
 *    Create one at: https://id.atlassian.com/manage-profile/security/api-tokens
 *
 * Note: Bitbucket App Passwords are deprecated and stop working in mid-2026.
 *
 * The tool definitions live in ./register-tools (shared with the Worker entry).
 * This file only wires up token auth and the stdio transport.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { BitbucketClient, BitbucketApiError } from "./lib/bitbucket-client";
import { registerTools, type ToolResult } from "./register-tools";

// --- Auth via token ---
// Preferred: Repository/Workspace Access Token (Bearer, no username needed)
const accessToken = process.env.BITBUCKET_ACCESS_TOKEN;
// Fallback: Atlassian API token (Basic auth with account email)
const email = process.env.BITBUCKET_EMAIL;
const apiToken = process.env.BITBUCKET_API_TOKEN;

let token: string;
let authType: "bearer" | "basic";

if (accessToken) {
  token = accessToken;
  authType = "bearer";
} else if (email && apiToken) {
  token = Buffer.from(`${email}:${apiToken}`).toString("base64");
  authType = "basic";
} else {
  console.error("Missing credentials. Provide one of:");
  console.error("  BITBUCKET_ACCESS_TOKEN  (Repository/Workspace Access Token — recommended)");
  console.error("  BITBUCKET_EMAIL + BITBUCKET_API_TOKEN  (Atlassian API token)");
  console.error("Create an API token at: https://id.atlassian.com/manage-profile/security/api-tokens");
  process.exit(1);
}

// --- Tool result helpers ---
function textResult(data: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

function errorResult(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

async function withClient<T>(fn: (client: BitbucketClient) => Promise<T>): Promise<ToolResult> {
  try {
    const client = new BitbucketClient(token, authType);
    const result = await fn(client);
    return textResult(result);
  } catch (err) {
    if (err instanceof BitbucketApiError) {
      return errorResult(err.message);
    }
    return errorResult(err instanceof Error ? err.message : "Unknown error");
  }
}

// --- Server setup ---
const server = new McpServer({ name: "Bitbucket (local)", version: "0.1.0" });
registerTools(server, withClient);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Bitbucket MCP server running on stdio");
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
