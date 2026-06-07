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
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { BitbucketClient, BitbucketApiError } from "./lib/bitbucket-client";
import { listWorkspaces } from "./tools/workspaces";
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

// --- Shared helpers ---
const workspaceParam = z.string().min(1, "workspace is required").describe("Bitbucket workspace slug (e.g., 'acme-team')");
const repoSlugParam = z.string().min(1, "repo_slug is required").describe("Repository slug (e.g., 'my-project')");
const branchParam = z.string().optional().describe("Branch name (defaults to repo's default branch)");

// Every tool in this server only reads from the Bitbucket API — none mutate.
const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

function textResult(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

function errorResult(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true as const };
}

async function withClient<T>(fn: (client: BitbucketClient) => Promise<T>) {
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

// Workspace tools
server.tool("list_workspaces", "List Bitbucket workspaces the authenticated user is a member of. Use this to discover workspace slugs for the other tools.",
  {},
  readOnly,
  async () => withClient((c) => listWorkspaces(c))
);

// Repository tools
server.tool("list_repositories", "List repositories in a Bitbucket workspace",
  { workspace: workspaceParam },
  readOnly,
  async ({ workspace }) => withClient((c) => listRepositories(c, workspace))
);

server.tool("get_repository", "Get details of a specific repository",
  { workspace: workspaceParam, repo_slug: repoSlugParam },
  readOnly,
  async ({ workspace, repo_slug }) => withClient((c) => getRepository(c, workspace, repo_slug))
);

// Branch tools
server.tool("list_branches", "List branches in a repository",
  { workspace: workspaceParam, repo_slug: repoSlugParam },
  readOnly,
  async ({ workspace, repo_slug }) => withClient((c) => listBranches(c, workspace, repo_slug))
);

server.tool("list_tags", "List tags in a repository",
  { workspace: workspaceParam, repo_slug: repoSlugParam },
  readOnly,
  async ({ workspace, repo_slug }) => withClient((c) => listTags(c, workspace, repo_slug))
);

server.tool("compare_branches", "Compare two branches and get the diff",
  { workspace: workspaceParam, repo_slug: repoSlugParam, from: z.string().describe("Source branch or commit"), to: z.string().describe("Destination branch or commit") },
  readOnly,
  async ({ workspace, repo_slug, from, to }) => withClient((c) => compareBranches(c, workspace, repo_slug, from, to))
);

// File tools
server.tool("get_file_tree", "List files and directories at a path in a repository",
  { workspace: workspaceParam, repo_slug: repoSlugParam, path: z.string().default("").describe("Directory path (empty for root)"), branch: branchParam },
  readOnly,
  async ({ workspace, repo_slug, path, branch }) => withClient(async (c) => {
    const ref = branch || (await getRepository(c, workspace, repo_slug)).defaultBranch;
    return getFileTree(c, workspace, repo_slug, path, ref);
  })
);

server.tool("read_file", "Read the content of a single file",
  { workspace: workspaceParam, repo_slug: repoSlugParam, path: z.string().describe("File path relative to repo root"), branch: branchParam },
  readOnly,
  async ({ workspace, repo_slug, path, branch }) => withClient(async (c) => {
    const ref = branch || (await getRepository(c, workspace, repo_slug)).defaultBranch;
    const content = await readFile(c, workspace, repo_slug, path, ref);
    return { path, content };
  })
);

server.tool("read_multiple_files", "Read multiple files in one call. Returns partial results if some files fail.",
  { workspace: workspaceParam, repo_slug: repoSlugParam, paths: z.array(z.string()).describe("Array of file paths to read"), branch: branchParam },
  readOnly,
  async ({ workspace, repo_slug, paths, branch }) => withClient(async (c) => {
    const ref = branch || (await getRepository(c, workspace, repo_slug)).defaultBranch;
    return readMultipleFiles(c, workspace, repo_slug, paths, ref);
  })
);

// Search tool
server.tool("search_code", "Search for code across a repository",
  { workspace: workspaceParam, repo_slug: repoSlugParam, query: z.string().describe("Search query string") },
  readOnly,
  async ({ workspace, repo_slug, query }) => withClient((c) => searchCode(c, workspace, repo_slug, query))
);

// Pull request tools
server.tool("list_pull_requests", "List pull requests in a repository",
  { workspace: workspaceParam, repo_slug: repoSlugParam, state: z.enum(["OPEN", "MERGED", "DECLINED", "SUPERSEDED"]).default("OPEN").describe("PR state to filter by") },
  readOnly,
  async ({ workspace, repo_slug, state }) => withClient((c) => listPullRequests(c, workspace, repo_slug, state))
);

server.tool("get_pull_request", "Get details of a specific pull request",
  { workspace: workspaceParam, repo_slug: repoSlugParam, pr_id: z.number().describe("Pull request ID") },
  readOnly,
  async ({ workspace, repo_slug, pr_id }) => withClient((c) => getPullRequest(c, workspace, repo_slug, pr_id))
);

server.tool("get_pull_request_diff", "Get the diff for a pull request",
  { workspace: workspaceParam, repo_slug: repoSlugParam, pr_id: z.number().describe("Pull request ID") },
  readOnly,
  async ({ workspace, repo_slug, pr_id }) => withClient((c) => getPullRequestDiff(c, workspace, repo_slug, pr_id))
);

server.tool("list_pull_request_comments", "List comments on a pull request",
  { workspace: workspaceParam, repo_slug: repoSlugParam, pr_id: z.number().describe("Pull request ID") },
  readOnly,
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
