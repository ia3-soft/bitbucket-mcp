import { describe, it, expect, vi } from "vitest";
import {
  listPullRequests,
  getPullRequest,
  getPullRequestDiff,
  listPullRequestComments,
} from "../../src/tools/pull-requests";
import { BitbucketClient } from "../../src/lib/bitbucket-client";

vi.mock("../../src/lib/bitbucket-client");

function mockClient(overrides: Partial<BitbucketClient> = {}): BitbucketClient {
  return { get: vi.fn(), getRaw: vi.fn(), ...overrides } as unknown as BitbucketClient;
}

describe("listPullRequests", () => {
  it("returns formatted PRs filtered by state", async () => {
    const client = mockClient({
      get: vi.fn().mockResolvedValue({
        values: [
          {
            id: 42,
            title: "Add feature",
            description: "Cool feature",
            state: "OPEN",
            author: { display_name: "Eric" },
            source: { branch: { name: "feature/cool" } },
            destination: { branch: { name: "main" } },
            created_on: "2026-01-01T00:00:00Z",
            updated_on: "2026-01-02T00:00:00Z",
            reviewers: [{ display_name: "Alice" }],
            comment_count: 3,
          },
        ],
      }),
    });

    const result = await listPullRequests(client, "ws", "repo", "OPEN");

    expect(client.get).toHaveBeenCalledWith("/repositories/ws/repo/pullrequests", {
      state: "OPEN",
      pagelen: "25",
    });
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(42);
    expect(result[0].author).toBe("Eric");
    expect(result[0].sourceBranch).toBe("feature/cool");
  });

  it("handles list responses without a reviewers field (live API omits it on list endpoints)", async () => {
    const client = mockClient({
      get: vi.fn().mockResolvedValue({
        values: [
          {
            // The real /pullrequests list endpoint returns a trimmed PR
            // representation with NO reviewers field — only the single-PR
            // detail endpoint includes it.
            id: 7,
            title: "Merged feature",
            description: "",
            state: "MERGED",
            author: { display_name: "Eric" },
            source: { branch: { name: "feature/x" } },
            destination: { branch: { name: "main" } },
            created_on: "2026-01-01T00:00:00Z",
            updated_on: "2026-01-02T00:00:00Z",
            comment_count: 0,
          },
        ],
      }),
    });

    const result = await listPullRequests(client, "ws", "repo", "MERGED");

    expect(result).toHaveLength(1);
    expect(result[0].state).toBe("MERGED");
    expect(result[0].reviewers).toEqual([]);
  });
});

describe("getPullRequest", () => {
  it("returns single PR details", async () => {
    const client = mockClient({
      get: vi.fn().mockResolvedValue({
        id: 42,
        title: "Add feature",
        description: "Cool feature",
        state: "OPEN",
        author: { display_name: "Eric" },
        source: { branch: { name: "feature/cool" } },
        destination: { branch: { name: "main" } },
        created_on: "2026-01-01T00:00:00Z",
        updated_on: "2026-01-02T00:00:00Z",
        reviewers: [{ display_name: "Alice" }],
        comment_count: 3,
      }),
    });

    const result = await getPullRequest(client, "ws", "repo", 42);

    expect(client.get).toHaveBeenCalledWith("/repositories/ws/repo/pullrequests/42");
    expect(result.title).toBe("Add feature");
  });
});

describe("getPullRequestDiff", () => {
  it("returns raw diff text", async () => {
    const client = mockClient({
      getRaw: vi.fn().mockResolvedValue("diff --git a/file.ts b/file.ts\n+new code"),
    });

    const result = await getPullRequestDiff(client, "ws", "repo", 42);

    expect(client.getRaw).toHaveBeenCalledWith("/repositories/ws/repo/pullrequests/42/diff");
    expect(result).toContain("+new code");
  });
});

describe("listPullRequestComments", () => {
  it("returns formatted comments", async () => {
    const client = mockClient({
      get: vi.fn().mockResolvedValue({
        values: [
          {
            id: 1,
            user: { display_name: "Alice" },
            content: { raw: "Looks good!" },
            created_on: "2026-01-01T00:00:00Z",
            inline: { path: "src/index.ts", from: null, to: 10 },
          },
        ],
      }),
    });

    const result = await listPullRequestComments(client, "ws", "repo", 42);

    expect(result).toHaveLength(1);
    expect(result[0].author).toBe("Alice");
    expect(result[0].content).toBe("Looks good!");
    expect(result[0].inline?.path).toBe("src/index.ts");
  });
});
