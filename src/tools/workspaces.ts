// src/tools/workspaces.ts
import { BitbucketClient } from "../lib/bitbucket-client";
import type { BitbucketWorkspace } from "../lib/types";

interface RawWorkspace {
  slug: string;
  name: string;
  uuid: string;
  is_private: boolean;
}

function toWorkspace(raw: RawWorkspace): BitbucketWorkspace {
  return {
    slug: raw.slug,
    name: raw.name,
    uuid: raw.uuid,
    isPrivate: raw.is_private,
  };
}

export async function listWorkspaces(
  client: BitbucketClient
): Promise<BitbucketWorkspace[]> {
  const data = await client.get<{ values: RawWorkspace[] }>("/workspaces", {
    pagelen: "100",
  });
  return data.values.map(toWorkspace);
}
