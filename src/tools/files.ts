import { BitbucketClient } from "../lib/bitbucket-client";
import type { BitbucketTreeEntry } from "../lib/types";

export async function getFileTree(
  client: BitbucketClient,
  workspace: string,
  repoSlug: string,
  path: string,
  branch: string
): Promise<BitbucketTreeEntry[]> {
  const apiPath = `/repositories/${workspace}/${repoSlug}/src/${branch}/${path}`;
  const data = await client.get<{ values: BitbucketTreeEntry[] }>(apiPath, { pagelen: "100" });
  return data.values;
}

export async function readFile(
  client: BitbucketClient,
  workspace: string,
  repoSlug: string,
  path: string,
  branch: string
): Promise<string> {
  return client.getRaw(`/repositories/${workspace}/${repoSlug}/src/${branch}/${path}`);
}

export interface FileResult {
  path: string;
  content: string | null;
  error: string | null;
}

export async function readMultipleFiles(
  client: BitbucketClient,
  workspace: string,
  repoSlug: string,
  paths: string[],
  branch: string
): Promise<FileResult[]> {
  const results = await Promise.allSettled(
    paths.map((p) => readFile(client, workspace, repoSlug, p, branch))
  );

  return paths.map((path, i) => {
    const result = results[i];
    if (result.status === "fulfilled") {
      return { path, content: result.value, error: null };
    }
    return { path, content: null, error: result.reason?.message || "Unknown error" };
  });
}
