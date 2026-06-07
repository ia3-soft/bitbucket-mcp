import { describe, it, expect, vi } from "vitest";
import { listWorkspaces } from "../../src/tools/workspaces";
import { BitbucketClient } from "../../src/lib/bitbucket-client";

vi.mock("../../src/lib/bitbucket-client");

function mockClient(overrides: Partial<BitbucketClient> = {}): BitbucketClient {
  return { get: vi.fn(), getRaw: vi.fn(), ...overrides } as unknown as BitbucketClient;
}

describe("listWorkspaces", () => {
  it("returns formatted workspaces the user is a member of", async () => {
    const client = mockClient({
      get: vi.fn().mockResolvedValue({
        values: [
          {
            slug: "ia3soft",
            name: "ia3soft",
            uuid: "{abc-123}",
            is_private: true,
            type: "workspace",
          },
          {
            slug: "acme-team",
            name: "Acme Team",
            uuid: "{def-456}",
            is_private: false,
            type: "workspace",
          },
        ],
        page: 1,
        size: 2,
      }),
    });

    const result = await listWorkspaces(client);

    expect(client.get).toHaveBeenCalledWith("/workspaces", { pagelen: "100" });
    expect(result).toHaveLength(2);
    expect(result[0].slug).toBe("ia3soft");
    expect(result[0].isPrivate).toBe(true);
    expect(result[1].slug).toBe("acme-team");
  });
});
