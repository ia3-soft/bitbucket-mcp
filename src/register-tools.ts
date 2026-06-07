// src/register-tools.ts
//
// Shared tool registration for both entry points:
//   - src/local.ts      (stdio transport, token auth)
//   - src/mcp-server.ts  (Cloudflare Worker / SSE transport, OAuth)
//
// Both runtimes expose the same 14 read-only Bitbucket tools. The only thing
// that differs between them is how an authenticated BitbucketClient is built,
// which each entry point injects as the `withClient` callback.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { BitbucketClient } from "./lib/bitbucket-client";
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

/** The shape both entry points' `withClient` helpers return. */
export type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  isError?: true;
};

/**
 * Runs `fn` with an authenticated client and maps the result (or error) to a
 * tool response. Each entry point supplies its own implementation — the local
 * server builds a token-based client, the Worker an OAuth one.
 */
export type WithClient = <T>(
  fn: (client: BitbucketClient) => Promise<T>
) => Promise<ToolResult>;

const workspaceParam = z
  .string()
  .min(1, "workspace is required")
  .describe("Bitbucket workspace slug (e.g., 'acme-team')");
const repoSlugParam = z
  .string()
  .min(1, "repo_slug is required")
  .describe("Repository slug (e.g., 'my-project')");
const branchParam = z
  .string()
  .optional()
  .describe("Branch name (defaults to repo's default branch)");

// Every tool only reads from the Bitbucket API — none mutate.
const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

/** Register all Bitbucket tools on `server`, using `withClient` for auth. */
export function registerTools(server: McpServer, withClient: WithClient): void {
  // --- Workspace tools ---

  server.tool(
    "list_workspaces",
    "List Bitbucket workspaces the authenticated user is a member of. Use this to discover workspace slugs for the other tools.",
    {},
    readOnly,
    async () => withClient((c) => listWorkspaces(c))
  );

  // --- Repository tools ---

  server.tool(
    "list_repositories",
    "List repositories in a Bitbucket workspace",
    { workspace: workspaceParam },
    readOnly,
    async ({ workspace }) => withClient((c) => listRepositories(c, workspace))
  );

  server.tool(
    "get_repository",
    "Get details of a specific repository",
    { workspace: workspaceParam, repo_slug: repoSlugParam },
    readOnly,
    async ({ workspace, repo_slug }) =>
      withClient((c) => getRepository(c, workspace, repo_slug))
  );

  // --- Branch tools ---

  server.tool(
    "list_branches",
    "List branches in a repository",
    { workspace: workspaceParam, repo_slug: repoSlugParam },
    readOnly,
    async ({ workspace, repo_slug }) =>
      withClient((c) => listBranches(c, workspace, repo_slug))
  );

  server.tool(
    "list_tags",
    "List tags in a repository",
    { workspace: workspaceParam, repo_slug: repoSlugParam },
    readOnly,
    async ({ workspace, repo_slug }) =>
      withClient((c) => listTags(c, workspace, repo_slug))
  );

  server.tool(
    "compare_branches",
    "Compare two branches and get the diff",
    {
      workspace: workspaceParam,
      repo_slug: repoSlugParam,
      from: z.string().describe("Source branch or commit"),
      to: z.string().describe("Destination branch or commit"),
    },
    readOnly,
    async ({ workspace, repo_slug, from, to }) =>
      withClient((c) => compareBranches(c, workspace, repo_slug, from, to))
  );

  // --- File tools ---

  server.tool(
    "get_file_tree",
    "List files and directories at a path in a repository",
    {
      workspace: workspaceParam,
      repo_slug: repoSlugParam,
      path: z.string().default("").describe("Directory path (empty for root)"),
      branch: branchParam,
    },
    readOnly,
    async ({ workspace, repo_slug, path, branch }) =>
      withClient(async (c) => {
        const ref = branch || (await getRepository(c, workspace, repo_slug)).defaultBranch;
        return getFileTree(c, workspace, repo_slug, path, ref);
      })
  );

  server.tool(
    "read_file",
    "Read the content of a single file",
    {
      workspace: workspaceParam,
      repo_slug: repoSlugParam,
      path: z.string().describe("File path relative to repo root"),
      branch: branchParam,
    },
    readOnly,
    async ({ workspace, repo_slug, path, branch }) =>
      withClient(async (c) => {
        const ref = branch || (await getRepository(c, workspace, repo_slug)).defaultBranch;
        const content = await readFile(c, workspace, repo_slug, path, ref);
        return { path, content };
      })
  );

  server.tool(
    "read_multiple_files",
    "Read multiple files in one call. Returns partial results if some files fail.",
    {
      workspace: workspaceParam,
      repo_slug: repoSlugParam,
      paths: z.array(z.string()).describe("Array of file paths to read"),
      branch: branchParam,
    },
    readOnly,
    async ({ workspace, repo_slug, paths, branch }) =>
      withClient(async (c) => {
        const ref = branch || (await getRepository(c, workspace, repo_slug)).defaultBranch;
        return readMultipleFiles(c, workspace, repo_slug, paths, ref);
      })
  );

  // --- Search tool ---

  server.tool(
    "search_code",
    "Search for code across a repository",
    {
      workspace: workspaceParam,
      repo_slug: repoSlugParam,
      query: z.string().describe("Search query string"),
    },
    readOnly,
    async ({ workspace, repo_slug, query }) =>
      withClient((c) => searchCode(c, workspace, repo_slug, query))
  );

  // --- Pull request tools ---

  server.tool(
    "list_pull_requests",
    "List pull requests in a repository",
    {
      workspace: workspaceParam,
      repo_slug: repoSlugParam,
      state: z
        .enum(["OPEN", "MERGED", "DECLINED", "SUPERSEDED"])
        .default("OPEN")
        .describe("PR state to filter by"),
    },
    readOnly,
    async ({ workspace, repo_slug, state }) =>
      withClient((c) => listPullRequests(c, workspace, repo_slug, state))
  );

  server.tool(
    "get_pull_request",
    "Get details of a specific pull request",
    {
      workspace: workspaceParam,
      repo_slug: repoSlugParam,
      pr_id: z.number().describe("Pull request ID"),
    },
    readOnly,
    async ({ workspace, repo_slug, pr_id }) =>
      withClient((c) => getPullRequest(c, workspace, repo_slug, pr_id))
  );

  server.tool(
    "get_pull_request_diff",
    "Get the diff for a pull request",
    {
      workspace: workspaceParam,
      repo_slug: repoSlugParam,
      pr_id: z.number().describe("Pull request ID"),
    },
    readOnly,
    async ({ workspace, repo_slug, pr_id }) =>
      withClient((c) => getPullRequestDiff(c, workspace, repo_slug, pr_id))
  );

  server.tool(
    "list_pull_request_comments",
    "List comments on a pull request",
    {
      workspace: workspaceParam,
      repo_slug: repoSlugParam,
      pr_id: z.number().describe("Pull request ID"),
    },
    readOnly,
    async ({ workspace, repo_slug, pr_id }) =>
      withClient((c) => listPullRequestComments(c, workspace, repo_slug, pr_id))
  );
}
