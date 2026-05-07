#!/usr/bin/env node
/**
 * Local stdio MCP server for testing with Claude Desktop.
 * Uses Bitbucket App Password instead of OAuth.
 *
 * Set BITBUCKET_USERNAME and BITBUCKET_APP_PASSWORD in environment.
 * Create an App Password at: https://bitbucket.org/account/settings/app-passwords/
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { BitbucketClient, BitbucketApiError } from "./lib/bitbucket-client";
import { listRepositories, getRepository } from "./tools/repositories";
import { listBranches, listTags, compareBranches } from "./tools/branches";
import { getFileTree, readFile, readMultipleFiles } from "./tools/files";
import { searchCode } from "./tools/search";
import {
  listPullRequests,
  getPullRequest,
  getPullRequestDiff,
  listPullRequestComments,
} from "./tools/pull-requests";

// --- Auth via App Password (Basic Auth) ---
const username = process.env.BITBUCKET_USERNAME;
const appPassword = process.env.BITBUCKET_APP_PASSWORD;

if (!username || !appPassword) {
  console.error("Missing BITBUCKET_USERNAME or BITBUCKET_APP_PASSWORD environment variables.");
  console.error("Create an App Password at: https://bitbucket.org/account/settings/app-passwords/");
  process.exit(1);
}

// Bitbucket App Passwords use Basic Auth, which returns a bearer-style token
// We'll modify the client to support Basic Auth directly
const basicToken = Buffer.from(`${username}:${appPassword}`).toString("base64");

// --- Shared helpers ---
const workspaceParam = z.string().describe("Bitbucket workspace slug (e.g., 'bamboosoftpanda')");
const repoSlugParam = z.string().describe("Repository slug (e.g., 'my-project')");
const branchParam = z.string().optional().describe("Branch name (defaults to repo's default branch)");

function textResult(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

function errorResult(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true as const };
}

async function withClient<T>(fn: (client: BitbucketClient) => Promise<T>) {
  try {
    const client = new BitbucketClient(basicToken, "basic");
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

// Repository tools
server.tool("list_repositories", "List repositories in a Bitbucket workspace",
  { workspace: workspaceParam },
  async ({ workspace }) => withClient((c) => listRepositories(c, workspace))
);

server.tool("get_repository", "Get details of a specific repository",
  { workspace: workspaceParam, repo_slug: repoSlugParam },
  async ({ workspace, repo_slug }) => withClient((c) => getRepository(c, workspace, repo_slug))
);

// Branch tools
server.tool("list_branches", "List branches in a repository",
  { workspace: workspaceParam, repo_slug: repoSlugParam },
  async ({ workspace, repo_slug }) => withClient((c) => listBranches(c, workspace, repo_slug))
);

server.tool("list_tags", "List tags in a repository",
  { workspace: workspaceParam, repo_slug: repoSlugParam },
  async ({ workspace, repo_slug }) => withClient((c) => listTags(c, workspace, repo_slug))
);

server.tool("compare_branches", "Compare two branches and get the diff",
  { workspace: workspaceParam, repo_slug: repoSlugParam, from: z.string().describe("Source branch or commit"), to: z.string().describe("Destination branch or commit") },
  async ({ workspace, repo_slug, from, to }) => withClient((c) => compareBranches(c, workspace, repo_slug, from, to))
);

// File tools
server.tool("get_file_tree", "List files and directories at a path in a repository",
  { workspace: workspaceParam, repo_slug: repoSlugParam, path: z.string().default("").describe("Directory path (empty for root)"), branch: branchParam },
  async ({ workspace, repo_slug, path, branch }) => withClient(async (c) => {
    const ref = branch || (await getRepository(c, workspace, repo_slug)).defaultBranch;
    return getFileTree(c, workspace, repo_slug, path, ref);
  })
);

server.tool("read_file", "Read the content of a single file",
  { workspace: workspaceParam, repo_slug: repoSlugParam, path: z.string().describe("File path relative to repo root"), branch: branchParam },
  async ({ workspace, repo_slug, path, branch }) => withClient(async (c) => {
    const ref = branch || (await getRepository(c, workspace, repo_slug)).defaultBranch;
    const content = await readFile(c, workspace, repo_slug, path, ref);
    return { path, content };
  })
);

server.tool("read_multiple_files", "Read multiple files in one call. Returns partial results if some files fail.",
  { workspace: workspaceParam, repo_slug: repoSlugParam, paths: z.array(z.string()).describe("Array of file paths to read"), branch: branchParam },
  async ({ workspace, repo_slug, paths, branch }) => withClient(async (c) => {
    const ref = branch || (await getRepository(c, workspace, repo_slug)).defaultBranch;
    return readMultipleFiles(c, workspace, repo_slug, paths, ref);
  })
);

// Search tool
server.tool("search_code", "Search for code across a repository",
  { workspace: workspaceParam, repo_slug: repoSlugParam, query: z.string().describe("Search query string") },
  async ({ workspace, repo_slug, query }) => withClient((c) => searchCode(c, workspace, repo_slug, query))
);

// Pull request tools
server.tool("list_pull_requests", "List pull requests in a repository",
  { workspace: workspaceParam, repo_slug: repoSlugParam, state: z.enum(["OPEN", "MERGED", "DECLINED", "SUPERSEDED"]).default("OPEN").describe("PR state to filter by") },
  async ({ workspace, repo_slug, state }) => withClient((c) => listPullRequests(c, workspace, repo_slug, state))
);

server.tool("get_pull_request", "Get details of a specific pull request",
  { workspace: workspaceParam, repo_slug: repoSlugParam, pr_id: z.number().describe("Pull request ID") },
  async ({ workspace, repo_slug, pr_id }) => withClient((c) => getPullRequest(c, workspace, repo_slug, pr_id))
);

server.tool("get_pull_request_diff", "Get the diff for a pull request",
  { workspace: workspaceParam, repo_slug: repoSlugParam, pr_id: z.number().describe("Pull request ID") },
  async ({ workspace, repo_slug, pr_id }) => withClient((c) => getPullRequestDiff(c, workspace, repo_slug, pr_id))
);

server.tool("list_pull_request_comments", "List comments on a pull request",
  { workspace: workspaceParam, repo_slug: repoSlugParam, pr_id: z.number().describe("Pull request ID") },
  async ({ workspace, repo_slug, pr_id }) => withClient((c) => listPullRequestComments(c, workspace, repo_slug, pr_id))
);

// Start
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Bitbucket MCP server running on stdio");
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
