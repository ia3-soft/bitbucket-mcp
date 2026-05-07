#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  BitbucketClient,
  type DeploymentEnvironment,
  type PipelineRun,
  type PipelineStep,
  type PipelineVariable,
  type PullRequest,
} from "./client.js";

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v || !v.trim()) {
    throw new Error(
      `Missing required env var ${name}. Configure it in your MCP server entry (claude_desktop_config.json or .claude/settings.json).`
    );
  }
  return v;
}

const email = requireEnv("BITBUCKET_EMAIL");
const token = requireEnv("BITBUCKET_API_TOKEN");
const defaultWorkspace = process.env.BITBUCKET_WORKSPACE?.trim() || undefined;

const client = new BitbucketClient(email, token, defaultWorkspace);

const server = new McpServer({
  name: "bamboosoft-bitbucket-mcp",
  version: "0.1.0",
});

const text = (value: unknown) => ({
  content: [
    { type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) },
  ],
});

const workspaceArg = z
  .string()
  .optional()
  .describe("Bitbucket workspace slug. Defaults to BITBUCKET_WORKSPACE env var if omitted.");
const repoArg = z.string().describe("Repository slug, e.g. eligard-doctor-portal");

// ---------------------------------------------------------------------------
// Repository helpers
// ---------------------------------------------------------------------------

server.tool(
  "list_repositories",
  "List repositories in a Bitbucket workspace.",
  { workspace: workspaceArg },
  async ({ workspace }) => {
    const ws = client.workspace(workspace);
    const repos = await client.paginate<{ slug: string; name: string; is_private: boolean; description?: string }>(
      `/repositories/${encodeURIComponent(ws)}?pagelen=100&fields=values.slug,values.name,values.is_private,values.description,next`
    );
    return text(
      repos.map((r) => ({
        slug: r.slug,
        name: r.name,
        private: r.is_private,
        description: r.description,
      }))
    );
  }
);

// ---------------------------------------------------------------------------
// Deployment environments
// ---------------------------------------------------------------------------

server.tool(
  "list_environments",
  "List deployment environments (Test/Staging/Production) defined for a repository.",
  { workspace: workspaceArg, repo: repoArg },
  async ({ workspace, repo }) => {
    const ws = client.workspace(workspace);
    const envs = await client.paginate<DeploymentEnvironment>(
      `/repositories/${encodeURIComponent(ws)}/${encodeURIComponent(repo)}/environments/?pagelen=100`
    );
    return text(
      envs.map((e) => ({ name: e.name, uuid: e.uuid, type: e.type }))
    );
  }
);

async function resolveEnvironmentUuid(workspace: string, repo: string, name: string): Promise<string> {
  const envs = await client.paginate<DeploymentEnvironment>(
    `/repositories/${encodeURIComponent(workspace)}/${encodeURIComponent(repo)}/environments/?pagelen=100`
  );
  const match = envs.find((e) => e.name.toLowerCase() === name.toLowerCase());
  if (!match) {
    throw new Error(
      `No deployment environment named "${name}" in ${workspace}/${repo}. Available: ${envs.map((e) => e.name).join(", ")}`
    );
  }
  return match.uuid;
}

// ---------------------------------------------------------------------------
// Variables: read
// ---------------------------------------------------------------------------

const variablesScope = z.object({
  workspace: workspaceArg,
  repo: repoArg,
  scope: z
    .enum(["repository", "deployment"])
    .describe('"repository" for repo-level pipeline variables, "deployment" for variables on a specific environment.'),
  environment: z
    .string()
    .optional()
    .describe('Required when scope="deployment" — environment name (case-insensitive), e.g. "Staging".'),
});

function variablesPath(workspace: string, repo: string, scope: "repository" | "deployment", envUuid?: string): string {
  if (scope === "repository") {
    return `/repositories/${encodeURIComponent(workspace)}/${encodeURIComponent(repo)}/pipelines_config/variables/?pagelen=100`;
  }
  if (!envUuid) throw new Error("environment is required for deployment scope");
  return `/repositories/${encodeURIComponent(workspace)}/${encodeURIComponent(repo)}/deployments_config/environments/${envUuid}/variables/?pagelen=100`;
}

server.tool(
  "list_variables",
  "List pipeline variables for a repository or deployment environment. Secured values are returned masked.",
  variablesScope.shape,
  async ({ workspace, repo, scope, environment }) => {
    const ws = client.workspace(workspace);
    const envUuid = scope === "deployment" ? await resolveEnvironmentUuid(ws, repo, environment!) : undefined;
    const items = await client.paginate<PipelineVariable>(variablesPath(ws, repo, scope, envUuid));
    return text(
      items
        .sort((a, b) => a.key.localeCompare(b.key))
        .map((v) => ({
          key: v.key,
          value: v.secured ? "<secured>" : v.value,
          secured: v.secured,
          uuid: v.uuid,
        }))
    );
  }
);

server.tool(
  "get_variable",
  "Get a single pipeline variable by key. Returns <secured> for secured values.",
  { ...variablesScope.shape, key: z.string().describe("Variable key, e.g. SMTP_HOST") },
  async ({ workspace, repo, scope, environment, key }) => {
    const ws = client.workspace(workspace);
    const envUuid = scope === "deployment" ? await resolveEnvironmentUuid(ws, repo, environment!) : undefined;
    const items = await client.paginate<PipelineVariable>(variablesPath(ws, repo, scope, envUuid));
    const match = items.find((v) => v.key === key);
    if (!match) return text(`Variable "${key}" not found in ${scope}${environment ? `/${environment}` : ""}.`);
    return text({
      key: match.key,
      value: match.secured ? "<secured>" : match.value,
      secured: match.secured,
      uuid: match.uuid,
    });
  }
);

// ---------------------------------------------------------------------------
// Variables: write
// ---------------------------------------------------------------------------

server.tool(
  "set_variable",
  "Create or update a pipeline variable. If a variable with the same key exists it is UPDATED; otherwise it is CREATED. Use secured=true for secrets — once secured, the value cannot be read back.",
  {
    ...variablesScope.shape,
    key: z.string().describe("Variable key"),
    value: z.string().describe("Variable value"),
    secured: z.boolean().default(false).describe("Whether to store as a secured (write-only) variable. Default false."),
  },
  async ({ workspace, repo, scope, environment, key, value, secured }) => {
    const ws = client.workspace(workspace);
    const envUuid = scope === "deployment" ? await resolveEnvironmentUuid(ws, repo, environment!) : undefined;
    const baseListPath = variablesPath(ws, repo, scope, envUuid).replace(/\?.*$/, "");
    const existing = await client.paginate<PipelineVariable>(variablesPath(ws, repo, scope, envUuid));
    const found = existing.find((v) => v.key === key);
    const body = { key, value, secured };
    if (found) {
      const updated = await client.request<PipelineVariable>("PUT", `${baseListPath}${found.uuid}`, body);
      return text({ action: "updated", key: updated.key, secured: updated.secured });
    }
    const created = await client.request<PipelineVariable>("POST", baseListPath, body);
    return text({ action: "created", key: created.key, secured: created.secured });
  }
);

server.tool(
  "delete_variable",
  "Delete a pipeline variable by key. Irreversible.",
  { ...variablesScope.shape, key: z.string().describe("Variable key to delete") },
  async ({ workspace, repo, scope, environment, key }) => {
    const ws = client.workspace(workspace);
    const envUuid = scope === "deployment" ? await resolveEnvironmentUuid(ws, repo, environment!) : undefined;
    const baseListPath = variablesPath(ws, repo, scope, envUuid).replace(/\?.*$/, "");
    const existing = await client.paginate<PipelineVariable>(variablesPath(ws, repo, scope, envUuid));
    const found = existing.find((v) => v.key === key);
    if (!found) return text(`Variable "${key}" not found — nothing to delete.`);
    await client.request("DELETE", `${baseListPath}${found.uuid}`);
    return text({ action: "deleted", key });
  }
);

// ---------------------------------------------------------------------------
// Pipelines (read-only)
// ---------------------------------------------------------------------------

server.tool(
  "list_pipelines",
  "List recent pipeline runs for a repository, newest first. Returns build number, state, result, branch, and trigger.",
  {
    workspace: workspaceArg,
    repo: repoArg,
    limit: z.number().int().min(1).max(50).default(10).describe("How many recent runs to return. Default 10."),
    branch: z.string().optional().describe('Optional branch filter, e.g. "main".'),
  },
  async ({ workspace, repo, limit, branch }) => {
    const ws = client.workspace(workspace);
    const params = new URLSearchParams({ sort: "-created_on", pagelen: String(limit) });
    if (branch) params.set("target.ref_name", branch);
    const path = `/repositories/${encodeURIComponent(ws)}/${encodeURIComponent(repo)}/pipelines/?${params}`;
    const page = await client.request<{ values: PipelineRun[] }>("GET", path);
    return text(
      (page.values ?? []).map((p) => ({
        build_number: p.build_number,
        state: p.state?.name,
        result: p.state?.result?.name,
        branch: p.target?.ref_name,
        commit: p.target?.commit?.hash?.slice(0, 8),
        trigger: p.trigger?.name,
        created_on: p.created_on,
        duration_seconds: p.duration_in_seconds,
        uuid: p.uuid,
      }))
    );
  }
);

server.tool(
  "get_pipeline",
  "Get full status of one pipeline run including each step's state and duration.",
  {
    workspace: workspaceArg,
    repo: repoArg,
    pipeline: z.string().describe("Pipeline UUID (with braces) OR build number, e.g. {abc-...} or 1234"),
  },
  async ({ workspace, repo, pipeline }) => {
    const ws = client.workspace(workspace);
    const id = /^\d+$/.test(pipeline) ? pipeline : pipeline;
    const run = await client.request<PipelineRun>(
      "GET",
      `/repositories/${encodeURIComponent(ws)}/${encodeURIComponent(repo)}/pipelines/${encodeURIComponent(id)}`
    );
    const stepsPage = await client.request<{ values: PipelineStep[] }>(
      "GET",
      `/repositories/${encodeURIComponent(ws)}/${encodeURIComponent(repo)}/pipelines/${encodeURIComponent(run.uuid)}/steps/?pagelen=50`
    );
    return text({
      build_number: run.build_number,
      state: run.state?.name,
      result: run.state?.result?.name,
      branch: run.target?.ref_name,
      commit: run.target?.commit?.hash?.slice(0, 8),
      trigger: run.trigger?.name,
      created_on: run.created_on,
      completed_on: run.completed_on,
      duration_seconds: run.duration_in_seconds,
      uuid: run.uuid,
      steps: (stepsPage.values ?? []).map((s) => ({
        name: s.name,
        state: s.state?.name,
        result: s.state?.result?.name,
        duration_seconds: s.duration_in_seconds,
      })),
    });
  }
);

// ---------------------------------------------------------------------------
// Pull requests
// ---------------------------------------------------------------------------

server.tool(
  "create_pull_request",
  "Create a pull request. Reviewers are passed by Bitbucket username.",
  {
    workspace: workspaceArg,
    repo: repoArg,
    title: z.string().describe("Pull request title"),
    source_branch: z.string().describe("Source branch name"),
    destination_branch: z.string().describe('Destination branch name, e.g. "main" or "dev"'),
    description: z.string().optional().describe("Markdown description"),
    reviewers: z.array(z.string()).optional().describe("Bitbucket usernames of reviewers, e.g. [\"hugohenry-garon\"]"),
    close_source_branch: z.boolean().default(true).describe("Delete source branch after merge. Default true."),
  },
  async ({ workspace, repo, title, source_branch, destination_branch, description, reviewers, close_source_branch }) => {
    const ws = client.workspace(workspace);
    // Resolve usernames -> account UUIDs (Bitbucket Cloud requires account_id/uuid for reviewers).
    const reviewerObjects: Array<{ uuid: string }> = [];
    for (const username of reviewers ?? []) {
      const user = await client.request<{ account_id?: string; uuid?: string; nickname?: string }>(
        "GET",
        `/users/${encodeURIComponent(username)}`
      );
      if (!user.uuid) {
        throw new Error(`Could not resolve UUID for reviewer "${username}".`);
      }
      reviewerObjects.push({ uuid: user.uuid });
    }
    const body = {
      title,
      description,
      source: { branch: { name: source_branch } },
      destination: { branch: { name: destination_branch } },
      close_source_branch,
      reviewers: reviewerObjects,
    };
    const pr = await client.request<PullRequest>(
      "POST",
      `/repositories/${encodeURIComponent(ws)}/${encodeURIComponent(repo)}/pullrequests`,
      body
    );
    return text({
      id: pr.id,
      title: pr.title,
      state: pr.state,
      url: pr.links?.html?.href,
      source: pr.source.branch.name,
      destination: pr.destination.branch.name,
      reviewers: pr.reviewers?.map((r) => r.display_name ?? r.username ?? r.uuid),
    });
  }
);

server.tool(
  "list_pull_requests",
  "List pull requests for a repository.",
  {
    workspace: workspaceArg,
    repo: repoArg,
    state: z
      .enum(["OPEN", "MERGED", "DECLINED", "SUPERSEDED"])
      .default("OPEN")
      .describe("PR state filter. Default OPEN."),
    limit: z.number().int().min(1).max(50).default(20),
  },
  async ({ workspace, repo, state, limit }) => {
    const ws = client.workspace(workspace);
    const params = new URLSearchParams({ state, pagelen: String(limit), sort: "-updated_on" });
    const page = await client.request<{ values: PullRequest[] }>(
      "GET",
      `/repositories/${encodeURIComponent(ws)}/${encodeURIComponent(repo)}/pullrequests?${params}`
    );
    return text(
      (page.values ?? []).map((pr) => ({
        id: pr.id,
        title: pr.title,
        state: pr.state,
        source: pr.source.branch.name,
        destination: pr.destination.branch.name,
        url: pr.links?.html?.href,
      }))
    );
  }
);

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

const transport = new StdioServerTransport();
await server.connect(transport);
