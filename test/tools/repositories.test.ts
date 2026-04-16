// test/tools/repositories.test.ts
import { describe, it, expect, vi } from "vitest";
import { listRepositories, getRepository } from "../../src/tools/repositories";
import { BitbucketClient } from "../../src/lib/bitbucket-client";

vi.mock("../../src/lib/bitbucket-client");

function mockClient(overrides: Partial<BitbucketClient> = {}): BitbucketClient {
  return {
    get: vi.fn(),
    getRaw: vi.fn(),
    ...overrides,
  } as unknown as BitbucketClient;
}

describe("listRepositories", () => {
  it("returns formatted repository list", async () => {
    const client = mockClient({
      get: vi.fn().mockResolvedValue({
        values: [
          {
            slug: "my-repo",
            name: "My Repo",
            full_name: "workspace/my-repo",
            description: "A cool repo",
            language: "typescript",
            mainbranch: { name: "main" },
            is_private: true,
            updated_on: "2026-01-01T00:00:00Z",
          },
        ],
        page: 1,
        size: 1,
      }),
    });

    const result = await listRepositories(client, "workspace");

    expect(client.get).toHaveBeenCalledWith("/repositories/workspace", { pagelen: "50" });
    expect(result).toHaveLength(1);
    expect(result[0].slug).toBe("my-repo");
    expect(result[0].defaultBranch).toBe("main");
  });
});

describe("getRepository", () => {
  it("returns formatted repository details", async () => {
    const client = mockClient({
      get: vi.fn().mockResolvedValue({
        slug: "my-repo",
        name: "My Repo",
        full_name: "workspace/my-repo",
        description: "A cool repo",
        language: "typescript",
        mainbranch: { name: "main" },
        is_private: true,
        updated_on: "2026-01-01T00:00:00Z",
      }),
    });

    const result = await getRepository(client, "workspace", "my-repo");

    expect(client.get).toHaveBeenCalledWith("/repositories/workspace/my-repo");
    expect(result.slug).toBe("my-repo");
    expect(result.language).toBe("typescript");
  });
});
