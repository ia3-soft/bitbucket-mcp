// test/tools/branches.test.ts
import { describe, it, expect, vi } from "vitest";
import { listBranches, listTags, compareBranches } from "../../src/tools/branches";
import { BitbucketClient } from "../../src/lib/bitbucket-client";

vi.mock("../../src/lib/bitbucket-client");

function mockClient(overrides: Partial<BitbucketClient> = {}): BitbucketClient {
  return { get: vi.fn(), getRaw: vi.fn(), ...overrides } as unknown as BitbucketClient;
}

describe("listBranches", () => {
  it("returns formatted branches", async () => {
    const client = mockClient({
      get: vi.fn().mockResolvedValue({
        values: [
          {
            name: "main",
            target: {
              hash: "abc123",
              date: "2026-01-01T00:00:00Z",
              message: "init",
              author: { raw: "Eric <eric@test.com>" },
            },
          },
        ],
      }),
    });

    const result = await listBranches(client, "ws", "repo");

    expect(client.get).toHaveBeenCalledWith("/repositories/ws/repo/refs/branches", { pagelen: "100" });
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("main");
    expect(result[0].target.hash).toBe("abc123");
  });
});

describe("listTags", () => {
  it("returns formatted tags", async () => {
    const client = mockClient({
      get: vi.fn().mockResolvedValue({
        values: [
          {
            name: "v1.0.0",
            target: {
              hash: "def456",
              date: "2026-01-01T00:00:00Z",
              message: "release 1.0",
            },
          },
        ],
      }),
    });

    const result = await listTags(client, "ws", "repo");

    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("v1.0.0");
  });
});

describe("compareBranches", () => {
  it("returns raw diff text", async () => {
    const client = mockClient({
      getRaw: vi.fn().mockResolvedValue("diff --git a/file.ts b/file.ts\n+new line"),
    });

    const result = await compareBranches(client, "ws", "repo", "main", "dev");

    expect(client.getRaw).toHaveBeenCalledWith("/repositories/ws/repo/diff/main..dev");
    expect(result).toContain("+new line");
  });
});
