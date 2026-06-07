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

  server.registerTool(
    "list_workspaces",
    {
      description:
        "List Bitbucket workspaces the authenticated user is a member of. Use this to discover workspace slugs for the other tools.",
      inputSchema: {},
      annotations: readOnly,
    },
    async () => withClient((c) => listWorkspaces(c))
  );

  // --- Repository tools ---

  server.registerTool(
    "list_repositories",
    {
      description: "List repositories in a Bitbucket workspace",
      inputSchema: { workspace: workspaceParam },
      annotations: readOnly,
    },
    async ({ workspace }) => withClient((c) => listRepositories(c, workspace))
  );

  server.registerTool(
    "get_repository",
    {
      description: "Get details of a specific repository",
      inputSchema: { workspace: workspaceParam, repo_slug: repoSlugParam },
      annotations: readOnly,
    },
    async ({ workspace, repo_slug }) =>
      withClient((c) => getRepository(c, workspace, repo_slug))
  );

  // --- Branch tools ---

  server.registerTool(
    "list_branches",
    {
      description: "List branches in a repository",
      inputSchema: { workspace: workspaceParam, repo_slug: repoSlugParam },
      annotations: readOnly,
    },
    async ({ workspace, repo_slug }) =>
      withClient((c) => listBranches(c, workspace, repo_slug))
  );

  server.registerTool(
    "list_tags",
    {
      description: "List tags in a repository",
      inputSchema: { workspace: workspaceParam, repo_slug: repoSlugParam },
      annotations: readOnly,
    },
    async ({ workspace, repo_slug }) =>
      withClient((c) => listTags(c, workspace, repo_slug))
  );

  server.registerTool(
    "compare_branches",
    {
      description: "Compare two branches and get the diff",
      inputSchema: {
        workspace: workspaceParam,
        repo_slug: repoSlugParam,
        from: z.string().describe("Source branch or commit"),
        to: z.string().describe("Destination branch or commit"),
      },
      annotations: readOnly,
    },
    async ({ workspace, repo_slug, from, to }) =>
      withClient((c) => compareBranches(c, workspace, repo_slug, from, to))
  );

  // --- File tools ---

  server.registerTool(
    "get_file_tree",
    {
      description: "List files and directories at a path in a repository",
      inputSchema: {
        workspace: workspaceParam,
        repo_slug: repoSlugParam,
        path: z.string().default("").describe("Directory path (empty for root)"),
        branch: branchParam,
      },
      annotations: readOnly,
    },
    async ({ workspace, repo_slug, path, branch }) =>
      withClient(async (c) => {
        const ref = branch || (await getRepository(c, workspace, repo_slug)).defaultBranch;
        return getFileTree(c, workspace, repo_slug, path, ref);
      })
  );

  server.registerTool(
    "read_file",
    {
      description: "Read the content of a single file",
      inputSchema: {
        workspace: workspaceParam,
        repo_slug: repoSlugParam,
        path: z.string().describe("File path relative to repo root"),
        branch: branchParam,
      },
      annotations: readOnly,
    },
    async ({ workspace, repo_slug, path, branch }) =>
      withClient(async (c) => {
        const ref = branch || (await getRepository(c, workspace, repo_slug)).defaultBranch;
        const content = await readFile(c, workspace, repo_slug, path, ref);
        return { path, content };
      })
  );

  server.registerTool(
    "read_multiple_files",
    {
      description:
        "Read multiple files in one call. Returns partial results if some files fail.",
      inputSchema: {
        workspace: workspaceParam,
        repo_slug: repoSlugParam,
        paths: z.array(z.string()).describe("Array of file paths to read"),
        branch: branchParam,
      },
      annotations: readOnly,
    },
    async ({ workspace, repo_slug, paths, branch }) =>
      withClient(async (c) => {
        const ref = branch || (await getRepository(c, workspace, repo_slug)).defaultBranch;
        return readMultipleFiles(c, workspace, repo_slug, paths, ref);
      })
  );

  // --- Search tool ---

  server.registerTool(
    "search_code",
    {
      description: "Search for code across a repository",
      inputSchema: {
        workspace: workspaceParam,
        repo_slug: repoSlugParam,
        query: z.string().describe("Search query string"),
      },
      annotations: readOnly,
    },
    async ({ workspace, repo_slug, query }) =>
      withClient((c) => searchCode(c, workspace, repo_slug, query))
  );

  // --- Pull request tools ---

  server.registerTool(
    "list_pull_requests",
    {
      description: "List pull requests in a repository",
      inputSchema: {
        workspace: workspaceParam,
        repo_slug: repoSlugParam,
        state: z
          .enum(["OPEN", "MERGED", "DECLINED", "SUPERSEDED"])
          .default("OPEN")
          .describe("PR state to filter by"),
      },
      annotations: readOnly,
    },
    async ({ workspace, repo_slug, state }) =>
      withClient((c) => listPullRequests(c, workspace, repo_slug, state))
  );

  server.registerTool(
    "get_pull_request",
    {
      description: "Get details of a specific pull request",
      inputSchema: {
        workspace: workspaceParam,
        repo_slug: repoSlugParam,
        pr_id: z.number().describe("Pull request ID"),
      },
      annotations: readOnly,
    },
    async ({ workspace, repo_slug, pr_id }) =>
      withClient((c) => getPullRequest(c, workspace, repo_slug, pr_id))
  );

  server.registerTool(
    "get_pull_request_diff",
    {
      description: "Get the diff for a pull request",
      inputSchema: {
        workspace: workspaceParam,
        repo_slug: repoSlugParam,
        pr_id: z.number().describe("Pull request ID"),
      },
      annotations: readOnly,
    },
    async ({ workspace, repo_slug, pr_id }) =>
      withClient((c) => getPullRequestDiff(c, workspace, repo_slug, pr_id))
  );

  server.registerTool(
    "list_pull_request_comments",
    {
      description: "List comments on a pull request",
      inputSchema: {
        workspace: workspaceParam,
        repo_slug: repoSlugParam,
        pr_id: z.number().describe("Pull request ID"),
      },
      annotations: readOnly,
    },
    async ({ workspace, repo_slug, pr_id }) =>
      withClient((c) => listPullRequestComments(c, workspace, repo_slug, pr_id))
  );
}
