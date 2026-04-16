// src/tools/branches.ts
import { BitbucketClient } from "../lib/bitbucket-client";
import type { BitbucketBranch, BitbucketTag } from "../lib/types";

interface RawBranch {
  name: string;
  target: {
    hash: string;
    date: string;
    message: string;
    author?: { raw: string };
  };
}

interface RawTag {
  name: string;
  target: {
    hash: string;
    date: string;
    message: string;
  };
}

export async function listBranches(
  client: BitbucketClient,
  workspace: string,
  repoSlug: string
): Promise<BitbucketBranch[]> {
  const data = await client.get<{ values: RawBranch[] }>(
    `/repositories/${workspace}/${repoSlug}/refs/branches`,
    { pagelen: "100" }
  );
  return data.values.map((b) => ({
    name: b.name,
    target: {
      hash: b.target.hash,
      date: b.target.date,
      message: b.target.message,
      author: b.target.author?.raw || "",
    },
  }));
}

export async function listTags(
  client: BitbucketClient,
  workspace: string,
  repoSlug: string
): Promise<BitbucketTag[]> {
  const data = await client.get<{ values: RawTag[] }>(
    `/repositories/${workspace}/${repoSlug}/refs/tags`,
    { pagelen: "100" }
  );
  return data.values.map((t) => ({
    name: t.name,
    target: {
      hash: t.target.hash,
      date: t.target.date,
      message: t.target.message,
    },
  }));
}

export async function compareBranches(
  client: BitbucketClient,
  workspace: string,
  repoSlug: string,
  from: string,
  to: string
): Promise<string> {
  return client.getRaw(`/repositories/${workspace}/${repoSlug}/diff/${from}..${to}`);
}
