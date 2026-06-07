// src/mcp-server.ts
import { McpAgent } from "agents/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { BitbucketClient, BitbucketApiError } from "./lib/bitbucket-client";
import { registerTools, type ToolResult } from "./register-tools";
import type { Env } from "./lib/types";

function textResult(data: unknown): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function errorResult(message: string): ToolResult {
  return {
    content: [{ type: "text", text: message }],
    isError: true,
  };
}

export class BitbucketMCP extends McpAgent<Env> {
  server = new McpServer({
    name: "Bitbucket",
    version: "0.1.0",
  });

  private async getClient(): Promise<BitbucketClient> {
    const accessToken = this.props?.accessToken as string;
    if (!accessToken) {
      throw new Error("Not authenticated. Please reconnect to Bitbucket.");
    }
    return new BitbucketClient(accessToken);
  }

  private async withClient<T>(
    fn: (client: BitbucketClient) => Promise<T>
  ): Promise<ToolResult> {
    try {
      const client = await this.getClient();
      const result = await fn(client);
      return textResult(result);
    } catch (err) {
      if (err instanceof BitbucketApiError) {
        if (err.code === "token_expired") {
          return errorResult("Your Bitbucket session has expired. Please reconnect.");
        }
        return errorResult(err.message);
      }
      return errorResult(err instanceof Error ? err.message : "Unknown error");
    }
  }

  async init() {
    registerTools(this.server, (fn) => this.withClient(fn));
  }
}
