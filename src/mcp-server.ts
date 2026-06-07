// src/mcp-server.ts
import { McpAgent } from "agents/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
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
import type { Env } from "./lib/types";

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

function textResult(data: unknown): { content: Array<{ type: "text"; text: string }> } {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

function errorResult(message: string): { content: Array<{ type: "text"; text: string }>; isError: true } {
  return {
    content: [{ type: "text" as const, text: message }],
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
  ): Promise<{ content: Array<{ type: "text"; text: string }>; isError?: true }> {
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
    // --- Workspace tools ---

    this.server.tool(
      "list_workspaces",
      "List Bitbucket workspaces the authenticated user is a member of. Use this to discover workspace slugs for the other tools.",
      {},
      readOnly,
      async () => this.withClient((c) => listWorkspaces(c))
    );

    // --- Repository tools ---

    this.server.tool(
      "list_repositories",
      "List repositories in a Bitbucket workspace",
      { workspace: workspaceParam },
      readOnly,
      async ({ workspace }) => this.withClient((c) => listRepositories(c, workspace))
    );

    this.server.tool(
      "get_repository",
      "Get details of a specific repository",
      { workspace: workspaceParam, repo_slug: repoSlugParam },
      readOnly,
      async ({ workspace, repo_slug }) =>
        this.withClient((c) => getRepository(c, workspace, repo_slug))
    );

    // --- Branch tools ---

    this.server.tool(
      "list_branches",
      "List branches in a repository",
      { workspace: workspaceParam, repo_slug: repoSlugParam },
      readOnly,
      async ({ workspace, repo_slug }) =>
        this.withClient((c) => listBranches(c, workspace, repo_slug))
    );

    this.server.tool(
      "list_tags",
      "List tags in a repository",
      { workspace: workspaceParam, repo_slug: repoSlugParam },
      readOnly,
      async ({ workspace, repo_slug }) =>
        this.withClient((c) => listTags(c, workspace, repo_slug))
    );

    this.server.tool(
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
        this.withClient((c) => compareBranches(c, workspace, repo_slug, from, to))
    );

    // --- File tools ---

    this.server.tool(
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
        this.withClient(async (c) => {
          const ref = branch || (await getRepository(c, workspace, repo_slug)).defaultBranch;
          return getFileTree(c, workspace, repo_slug, path, ref);
        })
    );

    this.server.tool(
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
        this.withClient(async (c) => {
          const ref = branch || (await getRepository(c, workspace, repo_slug)).defaultBranch;
          const content = await readFile(c, workspace, repo_slug, path, ref);
          return { path, content };
        })
    );

    this.server.tool(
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
        this.withClient(async (c) => {
          const ref = branch || (await getRepository(c, workspace, repo_slug)).defaultBranch;
          return readMultipleFiles(c, workspace, repo_slug, paths, ref);
        })
    );

    // --- Search tool ---

    this.server.tool(
      "search_code",
      "Search for code across a repository",
      {
        workspace: workspaceParam,
        repo_slug: repoSlugParam,
        query: z.string().describe("Search query string"),
      },
      readOnly,
      async ({ workspace, repo_slug, query }) =>
        this.withClient((c) => searchCode(c, workspace, repo_slug, query))
    );

    // --- Pull request tools ---

    this.server.tool(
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
        this.withClient((c) => listPullRequests(c, workspace, repo_slug, state))
    );

    this.server.tool(
      "get_pull_request",
      "Get details of a specific pull request",
      {
        workspace: workspaceParam,
        repo_slug: repoSlugParam,
        pr_id: z.number().describe("Pull request ID"),
      },
      readOnly,
      async ({ workspace, repo_slug, pr_id }) =>
        this.withClient((c) => getPullRequest(c, workspace, repo_slug, pr_id))
    );

    this.server.tool(
      "get_pull_request_diff",
      "Get the diff for a pull request",
      {
        workspace: workspaceParam,
        repo_slug: repoSlugParam,
        pr_id: z.number().describe("Pull request ID"),
      },
      readOnly,
      async ({ workspace, repo_slug, pr_id }) =>
        this.withClient((c) => getPullRequestDiff(c, workspace, repo_slug, pr_id))
    );

    this.server.tool(
      "list_pull_request_comments",
      "List comments on a pull request",
      {
        workspace: workspaceParam,
        repo_slug: repoSlugParam,
        pr_id: z.number().describe("Pull request ID"),
      },
      readOnly,
      async ({ workspace, repo_slug, pr_id }) =>
        this.withClient((c) => listPullRequestComments(c, workspace, repo_slug, pr_id))
    );
  }
}
