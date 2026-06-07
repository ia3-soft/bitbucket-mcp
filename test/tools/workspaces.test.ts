import { describe, it, expect, vi } from "vitest";
import { listWorkspaces } from "../../src/tools/workspaces";
import { BitbucketClient } from "../../src/lib/bitbucket-client";

vi.mock("../../src/lib/bitbucket-client");

function mockClient(overrides: Partial<BitbucketClient> = {}): BitbucketClient {
  return { get: vi.fn(), getRaw: vi.fn(), ...overrides } as unknown as BitbucketClient;
}

describe("listWorkspaces", () => {
  it("queries the non-deprecated /user/workspaces endpoint", async () => {
    const client = mockClient({ get: vi.fn().mockResolvedValue({ values: [] }) });
    await listWorkspaces(client);
    expect(client.get).toHaveBeenCalledWith("/user/workspaces", { pagelen: "100" });
  });

  it("maps bare workspace objects (slug/name/uuid at top level)", async () => {
    const client = mockClient({
      get: vi.fn().mockResolvedValue({
        values: [
          { slug: "ia3soft", name: "ia3soft", uuid: "{abc-123}", is_private: true },
          { slug: "acme-team", name: "Acme Team", uuid: "{def-456}", is_private: false },
        ],
      }),
    });

    const result = await listWorkspaces(client);

    expect(result).toHaveLength(2);
    expect(result[0].slug).toBe("ia3soft");
    expect(result[0].isPrivate).toBe(true);
    expect(result[1].slug).toBe("acme-team");
  });

  it("maps membership entries that nest the workspace under a `workspace` key", async () => {
    const client = mockClient({
      get: vi.fn().mockResolvedValue({
        values: [
          {
            type: "workspace_membership",
            permission: "owner",
            workspace: { slug: "ia3soft", name: "ia3soft", uuid: "{abc-123}", is_private: true },
          },
        ],
      }),
    });

    const result = await listWorkspaces(client);

    expect(result).toHaveLength(1);
    expect(result[0].slug).toBe("ia3soft");
    expect(result[0].name).toBe("ia3soft");
  });
});
