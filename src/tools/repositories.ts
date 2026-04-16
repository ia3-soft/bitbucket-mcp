// src/tools/repositories.ts
import { BitbucketClient } from "../lib/bitbucket-client";
import type { BitbucketRepository } from "../lib/types";

interface RawRepo {
  slug: string;
  name: string;
  full_name: string;
  description: string;
  language: string;
  mainbranch?: { name: string };
  is_private: boolean;
  updated_on: string;
}

function toRepo(raw: RawRepo): BitbucketRepository {
  return {
    slug: raw.slug,
    name: raw.name,
    fullName: raw.full_name,
    description: raw.description || "",
    language: raw.language || "",
    defaultBranch: raw.mainbranch?.name || "main",
    isPrivate: raw.is_private,
    updatedOn: raw.updated_on,
  };
}

export async function listRepositories(
  client: BitbucketClient,
  workspace: string
): Promise<BitbucketRepository[]> {
  const data = await client.get<{ values: RawRepo[] }>(
    `/repositories/${workspace}`,
    { pagelen: "50" }
  );
  return data.values.map(toRepo);
}

export async function getRepository(
  client: BitbucketClient,
  workspace: string,
  repoSlug: string
): Promise<BitbucketRepository> {
  const raw = await client.get<RawRepo>(`/repositories/${workspace}/${repoSlug}`);
  return toRepo(raw);
}
