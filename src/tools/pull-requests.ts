import { BitbucketClient } from "../lib/bitbucket-client";
import type { BitbucketPullRequest, BitbucketPRComment } from "../lib/types";

interface RawPR {
  id: number;
  title: string;
  description: string;
  state: string;
  author: { display_name: string };
  source: { branch: { name: string } };
  destination: { branch: { name: string } };
  created_on: string;
  updated_on: string;
  // Only present on the single-PR detail endpoint; the list endpoint omits it.
  reviewers?: Array<{ display_name: string }>;
  comment_count: number;
}

interface RawComment {
  id: number;
  user: { display_name: string };
  content: { raw: string };
  created_on: string;
  inline?: { path: string; from?: number | null; to?: number | null };
}

function toPR(raw: RawPR): BitbucketPullRequest {
  return {
    id: raw.id,
    title: raw.title,
    description: raw.description || "",
    state: raw.state as BitbucketPullRequest["state"],
    author: raw.author.display_name,
    sourceBranch: raw.source.branch.name,
    destBranch: raw.destination.branch.name,
    createdOn: raw.created_on,
    updatedOn: raw.updated_on,
    reviewers: (raw.reviewers ?? []).map((r) => r.display_name),
    commentCount: raw.comment_count,
  };
}

export async function listPullRequests(
  client: BitbucketClient,
  workspace: string,
  repoSlug: string,
  state: string
): Promise<BitbucketPullRequest[]> {
  const data = await client.get<{ values: RawPR[] }>(
    `/repositories/${workspace}/${repoSlug}/pullrequests`,
    { state, pagelen: "25" }
  );
  return data.values.map(toPR);
}

export async function getPullRequest(
  client: BitbucketClient,
  workspace: string,
  repoSlug: string,
  prId: number
): Promise<BitbucketPullRequest> {
  const raw = await client.get<RawPR>(`/repositories/${workspace}/${repoSlug}/pullrequests/${prId}`);
  return toPR(raw);
}

export async function getPullRequestDiff(
  client: BitbucketClient,
  workspace: string,
  repoSlug: string,
  prId: number
): Promise<string> {
  return client.getRaw(`/repositories/${workspace}/${repoSlug}/pullrequests/${prId}/diff`);
}

export async function listPullRequestComments(
  client: BitbucketClient,
  workspace: string,
  repoSlug: string,
  prId: number
): Promise<BitbucketPRComment[]> {
  const data = await client.get<{ values: RawComment[] }>(
    `/repositories/${workspace}/${repoSlug}/pullrequests/${prId}/comments`,
    { pagelen: "100" }
  );
  return data.values.map((c) => ({
    id: c.id,
    author: c.user.display_name,
    content: c.content.raw,
    createdOn: c.created_on,
    inline: c.inline
      ? {
          path: c.inline.path,
          from: c.inline.from ?? undefined,
          to: c.inline.to ?? undefined,
        }
      : undefined,
  }));
}
