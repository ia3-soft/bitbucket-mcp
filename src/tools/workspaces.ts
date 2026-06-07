// src/tools/workspaces.ts
import { BitbucketClient } from "../lib/bitbucket-client";
import type { BitbucketWorkspace } from "../lib/types";

interface RawWorkspaceObject {
  slug: string;
  name: string;
  uuid: string;
  is_private?: boolean;
}

// The cross-workspace /2.0/workspaces endpoint is deprecated (CHANGE-2770).
// /2.0/user/workspaces is the sanctioned replacement, but its items may either
// be a bare workspace object (slug/name/uuid at top level) or a membership
// wrapper that nests the workspace under a `workspace` key. Handle both.
interface RawUserWorkspaceEntry extends Partial<RawWorkspaceObject> {
  workspace?: RawWorkspaceObject;
}

function toWorkspace(entry: RawUserWorkspaceEntry): BitbucketWorkspace {
  const ws = entry.workspace ?? entry;
  return {
    slug: ws.slug ?? "",
    name: ws.name ?? "",
    uuid: ws.uuid ?? "",
    isPrivate: ws.is_private ?? false,
  };
}

export async function listWorkspaces(
  client: BitbucketClient
): Promise<BitbucketWorkspace[]> {
  const data = await client.get<{ values: RawUserWorkspaceEntry[] }>(
    "/user/workspaces",
    { pagelen: "100" }
  );
  return data.values.map(toWorkspace);
}
